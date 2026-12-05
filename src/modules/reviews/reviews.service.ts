import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import type { SelectQueryBuilder } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import {
  compareCalendarDates,
  todayInTimeZone,
} from '../../common/utils/calendar-date.util.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { AdminReviewQueryDto } from './dto/admin-review-query.dto.js';
import { CreateReviewDto } from './dto/create-review.dto.js';
import {
  PublicReviewResponseDto,
  ReviewDetailResponseDto,
  toPublicReviewResponse,
  toReviewDetailResponse,
} from './dto/review-response.dto.js';
import { ReviewQueryDto } from './dto/review-query.dto.js';
import { ReviewReplyDto } from './dto/review-reply.dto.js';
import {
  HotelRatingAggregate,
  HotelRatingSummary,
  RatingDistribution,
} from './dto/review-summary.dto.js';
import { UpdateReviewDto } from './dto/update-review.dto.js';
import { ReviewEntity } from './entities/review.entity.js';

const UNIQUE_VIOLATION_CODE = '23505';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

const EMPTY_DISTRIBUTION: RatingDistribution = {
  '1': 0,
  '2': 0,
  '3': 0,
  '4': 0,
  '5': 0,
};

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  const driverError = (
    error as QueryFailedError & { driverError?: { code?: string } }
  ).driverError;

  return driverError?.code === UNIQUE_VIOLATION_CODE;
}

function roundRating(value: number): number {
  return Math.round(value * 100) / 100;
}

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(ReviewEntity)
    private readonly reviewRepo: Repository<ReviewEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    private readonly config: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  // ---------------------------------------------------------------------------
  // Authorization helpers
  // ---------------------------------------------------------------------------

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private isAdmin(requester: Requester): boolean {
    return this.hasRole(requester, RoleEnum.ADMIN);
  }

  private assertCustomerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.CUSTOMER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.review.createRequiresCustomer'),
      );
    }
  }

  private assertPartnerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.review.partnerRequiresPartner'),
      );
    }
  }

  private assertAdminRole(requester: Requester): void {
    if (!this.isAdmin(requester)) {
      throw new ForbiddenException(
        this.i18n.t('errors.review.adminRequiresAdmin'),
      );
    }
  }

  // user_id always comes from the verified JWT, never from the request.
  private async resolvePartnerId(userId: string): Promise<string> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner.id;
  }

  // ---------------------------------------------------------------------------
  // Dates and pagination
  // ---------------------------------------------------------------------------

  private today(): string {
    return todayInTimeZone(this.config.get<string>('TZ') ?? 'Asia/Ho_Chi_Minh');
  }

  private applyFilters(
    qb: SelectQueryBuilder<ReviewEntity>,
    query: ReviewQueryDto,
  ): void {
    if (query.rating !== undefined) {
      qb.andWhere('review.rating = :rating', { rating: query.rating });
    }

    if (query.search) {
      qb.andWhere('review.comment ILIKE :search', {
        search: `%${query.search}%`,
      });
    }
  }

  private applySort(
    qb: SelectQueryBuilder<ReviewEntity>,
    query: ReviewQueryDto,
  ): void {
    const sortBy = query.sort_by ?? 'created_at';

    if (sortBy !== 'created_at' && sortBy !== 'rating') {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    const sortOrder = (query.sort_order ?? 'DESC').toUpperCase();

    if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`review.${sortBy}`, sortOrder as 'ASC' | 'DESC');

    if (sortBy !== 'created_at') {
      qb.addOrderBy('review.created_at', 'DESC');
    }
  }

  private async paginate<T>(
    qb: SelectQueryBuilder<ReviewEntity>,
    query: ReviewQueryDto,
    toDto: (review: ReviewEntity) => T,
  ): Promise<PaginationResult<T>> {
    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 10 : Number(query.limit);

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException(
        this.i18n.t('errors.review.invalidPagination'),
      );
    }

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items: items.map((review) => toDto(review)),
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    if (!Number.isInteger(limit) || limit < 1) {
      throw new BadRequestException(
        this.i18n.t('errors.review.invalidPagination'),
      );
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((review) => toDto(review)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Loading helpers
  // ---------------------------------------------------------------------------

  private reviewQuery(): SelectQueryBuilder<ReviewEntity> {
    return this.reviewRepo
      .createQueryBuilder('review')
      .leftJoin('review.customer', 'customer')
      .addSelect(['customer.id', 'customer.full_name', 'customer.avatar_url'])
      .leftJoin('review.hotel', 'hotel')
      .addSelect(['hotel.id', 'hotel.name']);
  }

  private async loadReview(id: string): Promise<ReviewEntity> {
    const review = await this.reviewRepo.findOne({
      where: { id },
      relations: { customer: true, hotel: true },
    });

    if (!review) {
      throw new NotFoundException(this.i18n.t('errors.review.notFound'));
    }

    return review;
  }

  private async loadReviewForRequester(
    id: string,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    const review = await this.loadReview(id);

    if (!this.isAdmin(requester) && review.customer_id !== requester.sub) {
      throw new NotFoundException(this.i18n.t('errors.review.notFound'));
    }

    return toReviewDetailResponse(review);
  }

  // A hotel is publicly reviewable only while it is approved and not deleted.
  private async findPublicHotelOrFail(hotelId: string): Promise<HotelEntity> {
    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  // ---------------------------------------------------------------------------
  // Eligibility
  // ---------------------------------------------------------------------------

  private assertReviewable(booking: BookingEntity): void {
    // COMPLETED is set by the booking scheduler once check-out has passed.
    // PENDING, CONFIRMED, CANCELLED and EXPIRED bookings are never reviewable.
    if (booking.status !== BookingStatus.COMPLETED) {
      throw new BadRequestException(
        this.i18n.t('errors.review.bookingNotCompleted', {
          args: { status: booking.status },
        }),
      );
    }

    // Defensive: a completed booking must have reached its check-out date in
    // the business timezone before it can be reviewed.
    if (compareCalendarDates(booking.check_out_date, this.today()) > 0) {
      throw new BadRequestException(
        this.i18n.t('errors.review.checkOutNotPassed'),
      );
    }
  }

  // Derives the reviewed hotel from the booking's room types. The client never
  // supplies a hotel id, and a booking spanning several hotels is rejected
  // because ReviewEntity stores exactly one hotel per booking.
  private resolveBookingHotelId(booking: BookingEntity): string {
    const hotelIds = new Set<string>();

    for (const item of booking.items ?? []) {
      const hotelId = item.room_type?.hotel?.id;

      if (!hotelId) {
        throw new BadRequestException(
          this.i18n.t('errors.review.invalidBookingHotel'),
        );
      }

      hotelIds.add(hotelId);
    }

    if (hotelIds.size !== 1) {
      throw new BadRequestException(
        this.i18n.t('errors.review.invalidBookingHotel'),
      );
    }

    return [...hotelIds][0];
  }

  // ---------------------------------------------------------------------------
  // Customer reviews
  // ---------------------------------------------------------------------------

  async create(
    dto: CreateReviewDto,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    this.assertCustomerRole(requester);

    const booking = await this.bookingRepo.findOne({
      where: { id: dto.booking_id },
      relations: {
        items: { room_type: { hotel: true } },
        review: true,
      },
    });

    // Another customer's booking is reported as 404 so its existence is not
    // disclosed.
    if (!booking || booking.customer_id !== requester.sub) {
      throw new NotFoundException(
        this.i18n.t('errors.review.bookingNotFound'),
      );
    }

    this.assertReviewable(booking);

    if (booking.review) {
      throw new ConflictException(this.i18n.t('errors.review.alreadyReviewed'));
    }

    const hotelId = this.resolveBookingHotelId(booking);

    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId },
      select: { id: true },
    });

    if (!hotel) {
      throw new BadRequestException(
        this.i18n.t('errors.review.hotelNotEligible'),
      );
    }

    const review = this.reviewRepo.create({
      booking_id: booking.id,
      customer_id: requester.sub,
      hotel_id: hotelId,
      rating: dto.rating,
      comment: dto.comment?.trim() || null,
      partner_reply: null,
      replied_at: null,
    });

    let reviewId: string;

    try {
      reviewId = (await this.reviewRepo.save(review)).id;
    } catch (error) {
      // The unique index on booking_id is the final protection against two
      // concurrent submissions for the same booking.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.review.alreadyReviewed'),
        );
      }

      throw error;
    }

    return this.loadReviewForRequester(reviewId, requester);
  }

  async findMy(
    query: ReviewQueryDto,
    requester: Requester,
  ): Promise<PaginationResult<ReviewDetailResponseDto>> {
    this.assertCustomerRole(requester);

    const qb = this.reviewQuery().where(
      'review.customer_id = :customerId',
      { customerId: requester.sub },
    );

    this.applyFilters(qb, query);
    this.applySort(qb, query);

    return this.paginate(qb, query, (review) =>
      toReviewDetailResponse(review),
    );
  }

  async findOne(
    id: string,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    return this.loadReviewForRequester(id, requester);
  }

  async update(
    id: string,
    dto: UpdateReviewDto,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    this.assertCustomerRole(requester);

    const review = await this.loadReview(id);

    if (review.customer_id !== requester.sub) {
      throw new NotFoundException(this.i18n.t('errors.review.notFound'));
    }

    if (dto.rating !== undefined) {
      review.rating = dto.rating;
    }

    if (dto.comment !== undefined) {
      review.comment = dto.comment?.trim() || null;
    }

    // Partner replies and booking/hotel associations are never touched here.
    await this.reviewRepo.save(review);

    return this.loadReviewForRequester(review.id, requester);
  }

  async remove(id: string, requester: Requester): Promise<null> {
    this.assertCustomerRole(requester);

    const review = await this.loadReview(id);

    if (review.customer_id !== requester.sub) {
      throw new NotFoundException(this.i18n.t('errors.review.notFound'));
    }

    // Soft delete: the row stays for audit, disappears from public listings and
    // aggregates, and the unique booking_id index still blocks a replacement
    // review. Re-review after deletion is therefore not supported.
    await this.reviewRepo.softDelete(review.id);

    return null;
  }

  // ---------------------------------------------------------------------------
  // Public hotel reviews
  // ---------------------------------------------------------------------------

  async findPublicByHotel(
    hotelId: string,
    query: ReviewQueryDto,
  ): Promise<PaginationResult<PublicReviewResponseDto>> {
    await this.findPublicHotelOrFail(hotelId);

    const qb = this.reviewQuery().where('review.hotel_id = :hotelId', {
      hotelId,
    });

    this.applyFilters(qb, query);
    this.applySort(qb, query);

    return this.paginate(qb, query, (review) =>
      toPublicReviewResponse(review),
    );
  }

  async getHotelSummary(hotelId: string): Promise<HotelRatingSummary> {
    await this.findPublicHotelOrFail(hotelId);

    const rows = await this.reviewRepo
      .createQueryBuilder('review')
      .select('review.rating', 'rating')
      .addSelect('COUNT(*)', 'count')
      .where('review.hotel_id = :hotelId', { hotelId })
      .groupBy('review.rating')
      .getRawMany<{ rating: string | number; count: string | number }>();

    const rating_distribution: RatingDistribution = {
      ...EMPTY_DISTRIBUTION,
    };
    let total_reviews = 0;
    let ratingSum = 0;

    for (const row of rows) {
      const rating = Number(row.rating);
      const count = Number(row.count);

      if (rating >= 1 && rating <= 5) {
        rating_distribution[String(rating) as keyof RatingDistribution] =
          count;
      }

      total_reviews += count;
      ratingSum += rating * count;
    }

    return {
      hotel_id: hotelId,
      average_rating:
        total_reviews === 0 ? 0 : roundRating(ratingSum / total_reviews),
      total_reviews,
      rating_distribution,
    };
  }

  // Bulk aggregate used by the hotel listing so one query covers a whole page
  // of hotels instead of one query per hotel.
  async getRatingSummaries(
    hotelIds: string[],
  ): Promise<Map<string, HotelRatingAggregate>> {
    const summaries = new Map<string, HotelRatingAggregate>();

    if (hotelIds.length === 0) {
      return summaries;
    }

    const uniqueIds = [...new Set(hotelIds)];

    const rows = await this.reviewRepo
      .createQueryBuilder('review')
      .select('review.hotel_id', 'hotel_id')
      .addSelect('COUNT(*)', 'total_reviews')
      .addSelect('AVG(review.rating)', 'average_rating')
      .where('review.hotel_id IN (:...hotelIds)', { hotelIds: uniqueIds })
      .groupBy('review.hotel_id')
      .getRawMany<{
        hotel_id: string;
        total_reviews: string | number;
        average_rating: string | number;
      }>();

    for (const row of rows) {
      summaries.set(row.hotel_id, {
        average_rating: roundRating(Number(row.average_rating)),
        total_reviews: Number(row.total_reviews),
      });
    }

    return summaries;
  }

  // ---------------------------------------------------------------------------
  // Partner review management
  // ---------------------------------------------------------------------------

  private async findOwnedHotelOrFail(
    hotelId: string,
    partnerId: string,
  ): Promise<HotelEntity> {
    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, partner_id: partnerId },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  private async loadPartnerReview(
    id: string,
    partnerId: string,
  ): Promise<ReviewEntity> {
    const review = await this.loadReview(id);

    if (review.hotel?.partner_id !== partnerId) {
      throw new NotFoundException(this.i18n.t('errors.review.notFound'));
    }

    return review;
  }

  async findPartnerByHotel(
    hotelId: string,
    query: ReviewQueryDto,
    requester: Requester,
  ): Promise<PaginationResult<ReviewDetailResponseDto>> {
    this.assertPartnerRole(requester);
    const partnerId = await this.resolvePartnerId(requester.sub);

    await this.findOwnedHotelOrFail(hotelId, partnerId);

    const qb = this.reviewQuery().where('review.hotel_id = :hotelId', {
      hotelId,
    });

    this.applyFilters(qb, query);
    this.applySort(qb, query);

    return this.paginate(qb, query, (review) =>
      toReviewDetailResponse(review),
    );
  }

  async findPartnerOne(
    id: string,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    this.assertPartnerRole(requester);
    const partnerId = await this.resolvePartnerId(requester.sub);
    const review = await this.loadPartnerReview(id, partnerId);

    return toReviewDetailResponse(review);
  }

  async reply(
    id: string,
    dto: ReviewReplyDto,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    this.assertPartnerRole(requester);
    const partnerId = await this.resolvePartnerId(requester.sub);
    const review = await this.loadPartnerReview(id, partnerId);

    const reply = dto.partner_reply?.trim() ?? '';

    if (reply.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.review.replyRequired'),
      );
    }

    // Only the reply is mutable here; rating, comment and associations stay
    // untouched.
    review.partner_reply = reply;
    review.replied_at = new Date();

    await this.reviewRepo.save(review);

    return toReviewDetailResponse(review);
  }

  // ---------------------------------------------------------------------------
  // Admin moderation
  // ---------------------------------------------------------------------------

  async adminFindAll(
    query: AdminReviewQueryDto,
    requester: Requester,
  ): Promise<PaginationResult<ReviewDetailResponseDto>> {
    this.assertAdminRole(requester);

    const qb = this.reviewQuery();

    if (query.hotel_id) {
      qb.andWhere('review.hotel_id = :hotel_id', {
        hotel_id: query.hotel_id,
      });
    }

    if (query.customer_id) {
      qb.andWhere('review.customer_id = :customer_id', {
        customer_id: query.customer_id,
      });
    }

    if (query.partner_id) {
      qb.andWhere('hotel.partner_id = :partner_id', {
        partner_id: query.partner_id,
      });
    }

    this.applyFilters(qb, query);
    this.applySort(qb, query);

    return this.paginate(qb, query, (review) =>
      toReviewDetailResponse(review),
    );
  }

  async adminFindOne(
    id: string,
    requester: Requester,
  ): Promise<ReviewDetailResponseDto> {
    this.assertAdminRole(requester);
    return toReviewDetailResponse(await this.loadReview(id));
  }

  async adminRemove(id: string, requester: Requester): Promise<null> {
    this.assertAdminRole(requester);

    const review = await this.loadReview(id);

    // The current schema has no moderation columns, so moderation is
    // soft deletion. A hide/unhide workflow would require a schema change.
    await this.reviewRepo.softDelete(review.id);

    return null;
  }
}
