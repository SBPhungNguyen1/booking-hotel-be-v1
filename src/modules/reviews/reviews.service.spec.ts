import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import { QueryFailedError } from 'typeorm';
import type { Repository } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { HotelEntity } from '../hotels/entities/hotel.entity.js';
import type { PartnerEntity } from '../partners/entities/partner.entity.js';
import type { CreateReviewDto } from './dto/create-review.dto.js';
import type { AdminReviewQueryDto } from './dto/admin-review-query.dto.js';
import type { ReviewQueryDto } from './dto/review-query.dto.js';
import type { ReviewReplyDto } from './dto/review-reply.dto.js';
import type { UpdateReviewDto } from './dto/update-review.dto.js';
import type { ReviewEntity } from './entities/review.entity.js';
import { ReviewsService } from './reviews.service.js';

type QueryBuilderMock = {
  leftJoin: ReturnType<typeof vi.fn>;
  addSelect: ReturnType<typeof vi.fn>;
  select: ReturnType<typeof vi.fn>;
  where: ReturnType<typeof vi.fn>;
  andWhere: ReturnType<typeof vi.fn>;
  orderBy: ReturnType<typeof vi.fn>;
  addOrderBy: ReturnType<typeof vi.fn>;
  groupBy: ReturnType<typeof vi.fn>;
  skip: ReturnType<typeof vi.fn>;
  take: ReturnType<typeof vi.fn>;
  getMany: ReturnType<typeof vi.fn>;
  getManyAndCount: ReturnType<typeof vi.fn>;
  getRawMany: ReturnType<typeof vi.fn>;
};

function makeQueryBuilder(): QueryBuilderMock {
  const qb = {
    leftJoin: vi.fn(),
    addSelect: vi.fn(),
    select: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    groupBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
    getRawMany: vi.fn(),
  } as QueryBuilderMock;

  for (const method of Object.values(qb)) {
    method.mockReturnValue(qb);
  }

  return qb;
}

const makeReview = (overrides: Partial<ReviewEntity> = {}): ReviewEntity =>
  ({
    id: 'review-1',
    booking_id: 'booking-1',
    customer_id: 'customer-1',
    hotel_id: 'hotel-1',
    rating: 5,
    comment: 'Excellent hotel.',
    partner_reply: null,
    replied_at: null,
    created_at: new Date('2026-11-25T10:00:00.000Z'),
    updated_at: new Date('2026-11-25T10:00:00.000Z'),
    ...overrides,
  }) as ReviewEntity;

const makeBooking = (
  overrides: Partial<BookingEntity> = {},
): BookingEntity =>
  ({
    id: 'booking-1',
    customer_id: 'customer-1',
    status: BookingStatus.COMPLETED,
    check_in_date: '2000-01-01',
    check_out_date: '2000-01-03',
    items: [
      {
        id: 'item-1',
        room_type: { id: 'room-1', hotel: { id: 'hotel-1' } },
      },
    ],
    review: null,
    ...overrides,
  }) as unknown as BookingEntity;

const makeDto = (overrides: Partial<CreateReviewDto> = {}): CreateReviewDto => ({
  booking_id: 'booking-1',
  rating: 5,
  comment: 'Excellent hotel.',
  ...overrides,
});

describe('ReviewsService', () => {
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const partner = { sub: 'partner-user', roles: [RoleEnum.PARTNER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const reviewQueryBuilder = makeQueryBuilder();

  const reviewRepo = {
    create: vi.fn((value: unknown) => value),
    save: vi.fn(),
    findOne: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => reviewQueryBuilder),
  };

  const bookingRepo = { findOne: vi.fn() };
  const hotelRepo = { findOne: vi.fn() };
  const partnerRepo = { findOne: vi.fn() };

  const config = {
    get: vi.fn((key: string) => (key === 'TZ' ? 'Asia/Ho_Chi_Minh' : undefined)),
  };

  const i18n = { t: vi.fn((key: string) => key) };

  let service: ReviewsService;

  beforeEach(() => {
    vi.clearAllMocks();

    for (const method of Object.values(reviewQueryBuilder)) {
      method.mockReturnValue(reviewQueryBuilder);
    }

    reviewQueryBuilder.getMany.mockResolvedValue([]);
    reviewQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
    reviewQueryBuilder.getRawMany.mockResolvedValue([]);

    reviewRepo.findOne.mockResolvedValue(makeReview());
    reviewRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });
    reviewRepo.save.mockImplementation(async (value: ReviewEntity) =>
      Object.assign({}, value, { id: value.id ?? 'review-1' }),
    );

    bookingRepo.findOne.mockResolvedValue(makeBooking());
    hotelRepo.findOne.mockResolvedValue({ id: 'hotel-1' });
    partnerRepo.findOne.mockResolvedValue({ id: 'partner-1' });

    service = new ReviewsService(
      reviewRepo as unknown as Repository<ReviewEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      hotelRepo as unknown as Repository<HotelEntity>,
      partnerRepo as unknown as Repository<PartnerEntity>,
      config as unknown as ConfigService,
      i18n as unknown as I18nService,
    );
  });

  describe('create', () => {
    it('creates a review from the booking and authenticated customer', async () => {
      const result = await service.create(makeDto(), customer);

      expect(reviewRepo.create).toHaveBeenCalledWith({
        booking_id: 'booking-1',
        customer_id: 'customer-1',
        hotel_id: 'hotel-1',
        rating: 5,
        comment: 'Excellent hotel.',
        partner_reply: null,
        replied_at: null,
      });
      expect(result.id).toBe('review-1');
    });

    it('derives the hotel from the booking instead of the request', async () => {
      await service.create(
        makeDto({ booking_id: 'booking-1' }) as CreateReviewDto,
        customer,
      );

      expect(reviewRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ hotel_id: 'hotel-1' }),
      );
      expect(bookingRepo.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'booking-1' } }),
      );
    });

    it('rejects a requester without the customer role', async () => {
      await expect(service.create(makeDto(), admin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it("rejects another customer's booking", async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it.each([
      BookingStatus.PENDING,
      BookingStatus.CONFIRMED,
      BookingStatus.CANCELLED,
      BookingStatus.EXPIRED,
    ])('rejects a %s booking', async (status) => {
      bookingRepo.findOne.mockResolvedValue(makeBooking({ status }));

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(reviewRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a completed booking whose check-out has not passed', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ check_out_date: '2999-01-03' }),
      );

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a booking that already has a review', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ review: makeReview() }),
      );

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('maps a concurrent duplicate insert to a conflict', async () => {
      const error = Object.assign(
        new QueryFailedError('INSERT', [], new Error('duplicate key')),
        { driverError: { code: '23505' } },
      );
      reviewRepo.save.mockRejectedValue(error);

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects a booking whose items resolve to several hotels', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({
          items: [
            { id: 'item-1', room_type: { hotel: { id: 'hotel-1' } } },
            { id: 'item-2', room_type: { hotel: { id: 'hotel-2' } } },
          ],
        } as unknown as Partial<BookingEntity>),
      );

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a booking whose hotel no longer exists', async () => {
      hotelRepo.findOne.mockResolvedValue(null);

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('update and delete', () => {
    it('lets the owner update rating and comment', async () => {
      await service.update(
        'review-1',
        { rating: 4, comment: '  Good stay.  ' } as UpdateReviewDto,
        customer,
      );

      expect(reviewRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 4, comment: 'Good stay.' }),
      );
    });

    it('does not overwrite the partner reply when a customer edits', async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({
          partner_reply: 'Thank you!',
          replied_at: new Date('2026-11-26T10:00:00.000Z'),
        }),
      );

      await service.update('review-1', { rating: 3 } as UpdateReviewDto, customer);

      expect(reviewRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          rating: 3,
          partner_reply: 'Thank you!',
        }),
      );
    });

    it("does not let a customer update another customer's review", async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({ customer_id: 'someone-else' }),
      );

      await expect(
        service.update('review-1', { rating: 1 } as UpdateReviewDto, customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('soft deletes an own review', async () => {
      await service.remove('review-1', customer);

      expect(reviewRepo.softDelete).toHaveBeenCalledWith('review-1');
    });

    it("does not let a customer delete another customer's review", async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({ customer_id: 'someone-else' }),
      );

      await expect(service.remove('review-1', customer)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(reviewRepo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('public listing and summary', () => {
    it('returns 404 for a hotel that is not approved', async () => {
      hotelRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findPublicByHotel('hotel-1', {
          page: 1,
          limit: 10,
        } as ReviewQueryDto),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', status: HotelStatus.APPROVED },
        select: { id: true },
      });
    });

    it('lists only public customer fields', async () => {
      reviewQueryBuilder.getManyAndCount.mockResolvedValue([
        [
          makeReview({
            customer: {
              id: 'customer-1',
              full_name: 'Nguyen Van A',
              avatar_url: null,
              email: 'secret@example.com',
            } as unknown as ReviewEntity['customer'],
          }),
        ],
        1,
      ]);

      const result = await service.findPublicByHotel('hotel-1', {
        page: 1,
        limit: 10,
      } as ReviewQueryDto);

      expect(result.meta).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        total_pages: 1,
      });
      expect(result.items[0]).toEqual(
        expect.objectContaining({
          id: 'review-1',
          rating: 5,
          customer: {
            id: 'customer-1',
            display_name: 'Nguyen A.',
            avatar_url: null,
          },
        }),
      );
      expect(result.items[0]).not.toHaveProperty('booking_id');
      expect(JSON.stringify(result.items[0])).not.toContain('secret@example.com');
    });

    it('applies the rating filter and whitelisted sort', async () => {
      await service.findPublicByHotel('hotel-1', {
        page: 1,
        limit: 10,
        rating: 5,
        sort_by: 'rating',
        sort_order: 'ASC',
      } as ReviewQueryDto);

      expect(reviewQueryBuilder.andWhere).toHaveBeenCalledWith(
        'review.rating = :rating',
        { rating: 5 },
      );
      expect(reviewQueryBuilder.orderBy).toHaveBeenCalledWith(
        'review.rating',
        'ASC',
      );
    });

    it('aggregates average, count and distribution in the database', async () => {
      reviewQueryBuilder.getRawMany.mockResolvedValue([
        { rating: '5', count: '2' },
        { rating: '4', count: '1' },
      ]);

      const result = await service.getHotelSummary('hotel-1');

      expect(result).toEqual({
        hotel_id: 'hotel-1',
        average_rating: 4.67,
        total_reviews: 3,
        rating_distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 2 },
      });
    });

    it('returns zero values when a hotel has no reviews', async () => {
      const result = await service.getHotelSummary('hotel-1');

      expect(result).toEqual({
        hotel_id: 'hotel-1',
        average_rating: 0,
        total_reviews: 0,
        rating_distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      });
    });

    it('bulk aggregates several hotels in one query', async () => {
      reviewQueryBuilder.getRawMany.mockResolvedValue([
        { hotel_id: 'hotel-1', total_reviews: '2', average_rating: '4.5' },
        { hotel_id: 'hotel-2', total_reviews: '1', average_rating: '5' },
      ]);

      const summaries = await service.getRatingSummaries([
        'hotel-1',
        'hotel-2',
      ]);

      expect(summaries.get('hotel-1')).toEqual({
        average_rating: 4.5,
        total_reviews: 2,
      });
      expect(summaries.get('hotel-2')).toEqual({
        average_rating: 5,
        total_reviews: 1,
      });
    });

    it('skips the aggregate query when no hotels are supplied', async () => {
      const summaries = await service.getRatingSummaries([]);

      expect(summaries.size).toBe(0);
      expect(reviewRepo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('partner replies', () => {
    it("lists reviews only for the partner's own hotel", async () => {
      await service.findPartnerByHotel('hotel-1', {
        page: 1,
        limit: 10,
      } as ReviewQueryDto, partner);

      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: 'partner-user' },
        select: { id: true },
      });
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', partner_id: 'partner-1' },
        select: { id: true },
      });
    });

    it('rejects a hotel owned by another partner', async () => {
      hotelRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findPartnerByHotel('hotel-1', {
          page: 1,
          limit: 10,
        } as ReviewQueryDto, partner),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('saves a trimmed reply with the server timestamp', async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({
          hotel: { id: 'hotel-1', partner_id: 'partner-1' } as unknown as HotelEntity,
        }),
      );

      const result = await service.reply(
        'review-1',
        { partner_reply: '  Thank you  ' } as ReviewReplyDto,
        partner,
      );

      const saved = reviewRepo.save.mock.calls[0][0] as ReviewEntity;
      expect(saved.partner_reply).toBe('Thank you');
      expect(saved.replied_at).toBeInstanceOf(Date);
      expect(result.partner_reply).toBe('Thank you');
    });

    it("rejects a review of another partner's hotel", async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({
          hotel: { id: 'hotel-1', partner_id: 'partner-2' } as unknown as HotelEntity,
        }),
      );

      await expect(
        service.reply(
          'review-1',
          { partner_reply: 'Thanks' } as ReviewReplyDto,
          partner,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(reviewRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a whitespace-only reply', async () => {
      reviewRepo.findOne.mockResolvedValue(
        makeReview({
          hotel: { id: 'hotel-1', partner_id: 'partner-1' } as unknown as HotelEntity,
        }),
      );

      await expect(
        service.reply(
          'review-1',
          { partner_reply: '   ' } as ReviewReplyDto,
          partner,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('admin moderation', () => {
    it('rejects non-admins on the admin listing', async () => {
      await expect(
        service.adminFindAll({ page: 1, limit: 10 } as AdminReviewQueryDto, customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lists reviews with admin filters', async () => {
      await service.adminFindAll(
        {
          page: 1,
          limit: 10,
          hotel_id: 'hotel-1',
          customer_id: 'customer-1',
          partner_id: 'partner-1',
        } as AdminReviewQueryDto,
        admin,
      );

      expect(reviewQueryBuilder.andWhere).toHaveBeenCalledWith(
        'review.hotel_id = :hotel_id',
        { hotel_id: 'hotel-1' },
      );
      expect(reviewQueryBuilder.andWhere).toHaveBeenCalledWith(
        'review.customer_id = :customer_id',
        { customer_id: 'customer-1' },
      );
      expect(reviewQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.partner_id = :partner_id',
        { partner_id: 'partner-1' },
      );
    });

    it('soft deletes a review during moderation', async () => {
      await service.adminRemove('review-1', admin);

      expect(reviewRepo.softDelete).toHaveBeenCalledWith('review-1');
    });

    it('rejects a customer on the admin moderation path', async () => {
      await expect(
        service.adminRemove('review-1', customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(reviewRepo.softDelete).not.toHaveBeenCalled();
    });
  });
});
