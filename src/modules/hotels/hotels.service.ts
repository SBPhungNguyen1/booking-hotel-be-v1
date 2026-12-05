import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, QueryFailedError, Repository } from 'typeorm';
import type { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { resolveStayNights } from '../../common/utils/stay-date.util.js';
import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { HotelImageResponseDto } from '../hotel-images/dto/hotel-image-response.dto.js';
import { HotelImageEntity } from '../hotel-images/entities/hotel-image.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import type { HotelRatingAggregate } from '../reviews/dto/review-summary.dto.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import { CreateHotelDto } from './dto/create-hotel.dto.js';
import { QueryAdminHotelDto } from './dto/query-admin-hotel.dto.js';
import { HOTEL_SORT_FIELDS, QueryHotelDto } from './dto/query-hotel.dto.js';
import { QueryPartnerHotelDto } from './dto/query-partner-hotel.dto.js';
import { SearchHotelsDto } from './dto/search-hotels.dto.js';
import { RejectHotelDto } from './dto/reject-hotel.dto.js';
import { UpdateHotelAmenitiesDto } from './dto/update-hotel-amenities.dto.js';
import { UpdateHotelDto } from './dto/update-hotel.dto.js';
import { HotelEntity } from './entities/hotel.entity.js';

const UNIQUE_VIOLATION_CODE = '23505';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

type PublicHotelView = Omit<
  HotelEntity,
  | 'partner_id'
  | 'partner'
  | 'approved_by_id'
  | 'approved_by'
  | 'approved_at'
  | 'rejection_reason'
  | 'deleted_at'
  | 'amenities'
  | 'images'
  | 'rooms'
  | 'reviews'
> & {
  amenities?: AmenityEntity[];
  images?: HotelImageResponseDto[];
  average_rating: number;
  total_reviews: number;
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

@Injectable()
export class HotelsService {
  constructor(
    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    @InjectRepository(AmenityEntity)
    private readonly amenityRepo: Repository<AmenityEntity>,

    @InjectRepository(HotelImageEntity)
    private readonly imageRepo: Repository<HotelImageEntity>,

    private readonly reviewsService: ReviewsService,
    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private assertPartnerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.hotel.manageRequiresPartner'),
      );
    }
  }

  private assertAdminRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.ADMIN)) {
      throw new ForbiddenException(
        this.i18n.t('errors.hotel.moderateRequiresAdmin'),
      );
    }
  }

  // user_id always comes from the verified JWT, never from the request body.
  private async resolvePartner(requester: Requester): Promise<PartnerEntity> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: requester.sub },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner;
  }

  // Soft-deleted rows are excluded by TypeORM, so a slug can be reused
  // after its previous hotel has been deleted.
  private async assertSlugAvailable(
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const isSlugTaken = await this.hotelRepo.exists({
      where: excludeId ? { slug, id: Not(excludeId) } : { slug },
    });

    if (isSlugTaken) {
      throw new ConflictException(this.i18n.t('errors.hotel.slugInUse'));
    }
  }

  private async saveHotel(hotel: HotelEntity): Promise<HotelEntity> {
    try {
      return await this.hotelRepo.save(hotel);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(this.i18n.t('errors.hotel.slugInUse'));
      }

      throw error;
    }
  }

  private async saveHotelWith(
    manager: EntityManager,
    hotel: HotelEntity,
  ): Promise<HotelEntity> {
    try {
      return await manager.getRepository(HotelEntity).save(hotel);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(this.i18n.t('errors.hotel.slugInUse'));
      }

      throw error;
    }
  }

  private async findOwnedHotel(
    id: string,
    requester: Requester,
    withAmenities = false,
  ): Promise<HotelEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);

    const hotel = await this.hotelRepo.findOne({
      where: { id, partner_id: partner.id },
      ...(withAmenities
        ? { relations: { amenities: { category: true } } }
        : {}),
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  private async findOwnedHotelWith(
    manager: EntityManager,
    id: string,
    partnerId: string,
  ): Promise<HotelEntity> {
    const hotel = await manager.getRepository(HotelEntity).findOne({
      where: { id, partner_id: partnerId },
      relations: { amenities: { category: true } },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  private async findHotelById(id: string): Promise<HotelEntity> {
    const hotel = await this.hotelRepo.findOne({
      where: { id },
      relations: {
        partner: true,
        amenities: { category: true },
      },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  private assertHotelStatus(
    hotel: HotelEntity,
    allowedStatuses: HotelStatus[],
    action: string,
  ): void {
    if (!allowedStatuses.includes(hotel.status)) {
      throw new BadRequestException(
        this.i18n.t('errors.hotel.invalidStatusTransition', {
          args: {
            action: this.i18n.t(`errors.hotel.action.${action}`),
            status: hotel.status,
          },
        }),
      );
    }
  }

  private assertHotelEditable(hotel: HotelEntity): void {
    this.assertHotelStatus(
      hotel,
      [HotelStatus.DRAFT, HotelStatus.REJECTED],
      'modify',
    );
  }

  private assertHotelReadyForSubmission(hotel: HotelEntity): void {
    const requiredValues = [
      hotel.name,
      hotel.slug,
      hotel.hotel_type,
      hotel.address,
      hotel.city,
      hotel.country,
    ];

    const isIncomplete = requiredValues.some(
      (value) => typeof value !== 'string' || value.trim().length === 0,
    );

    if (isIncomplete) {
      throw new BadRequestException(this.i18n.t('errors.hotel.incomplete'));
    }
  }

  private decimalToString(value: number | null | undefined): string | null {
    return value === undefined || value === null ? null : String(value);
  }

  private dedupeAmenityIds(ids?: string[]): string[] {
    return [...new Set(ids ?? [])];
  }

  private assertNoDuplicateAmenityIds(ids: string[]): void {
    if (this.dedupeAmenityIds(ids).length !== ids.length) {
      throw new BadRequestException(
        this.i18n.t('errors.hotel.duplicateAmenityIds'),
      );
    }
  }

  private applyHotelFilters(
    qb: SelectQueryBuilder<HotelEntity>,
    query: QueryHotelDto,
  ): void {
    if (query.keyword) {
      qb.andWhere('hotel.name ILIKE :keyword', {
        keyword: `%${query.keyword}%`,
      });
    }

    if (query.city) {
      qb.andWhere('hotel.city ILIKE :city', { city: query.city });
    }

    if (query.district) {
      qb.andWhere('hotel.district ILIKE :district', {
        district: query.district,
      });
    }

    if (query.hotel_type) {
      qb.andWhere('hotel.hotel_type ILIKE :hotel_type', {
        hotel_type: query.hotel_type,
      });
    }

    if (query.star_rating !== undefined) {
      qb.andWhere('hotel.star_rating = :star_rating', {
        star_rating: query.star_rating,
      });
    }

    // A hotel must provide every requested amenity. Each EXISTS clause is
    // parameterized and keeps pagination correct without joining duplicates.
    this.dedupeAmenityIds(query.amenity_ids).forEach((amenityId, index) => {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM hotel_amenities ha_${index} ` +
          `WHERE ha_${index}.hotel_id = hotel.id ` +
          `AND ha_${index}.amenity_id = :amenity_id_${index})`,
        { [`amenity_id_${index}`]: amenityId },
      );
    });
  }

  private applyHotelSort(
    qb: SelectQueryBuilder<HotelEntity>,
    query: QueryHotelDto,
  ): void {
    const sortBy = query.sort_by ?? 'created_at';
    const sortOrder = (query.order ?? query.sort_order ?? 'DESC').toUpperCase();

    if (sortBy === 'price') {
      throw new BadRequestException(
        this.i18n.t('errors.common.priceSortRequiresStay'),
      );
    }

    if (!(HOTEL_SORT_FIELDS as readonly string[]).includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`hotel.${sortBy}`, sortOrder as 'ASC' | 'DESC');
  }

  private paginationParams(query: QueryHotelDto): {
    page: number;
    limit: number;
  } {
    return {
      page: query.page === undefined ? 1 : Number(query.page),
      limit: query.limit === undefined ? -1 : Number(query.limit),
    };
  }

  private async paginate<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    page: number,
    limit: number,
  ): Promise<PaginationResult<T>> {
    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items,
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  private applyUpdateFields(hotel: HotelEntity, dto: UpdateHotelDto): void {
    if (dto.name !== undefined) hotel.name = dto.name;
    if (dto.slug !== undefined) hotel.slug = dto.slug;
    if (dto.description !== undefined) {
      hotel.description = dto.description ?? null;
    }
    if (dto.hotel_type !== undefined) hotel.hotel_type = dto.hotel_type;
    if (dto.star_rating !== undefined) {
      hotel.star_rating = dto.star_rating ?? null;
    }
    if (dto.address !== undefined) hotel.address = dto.address;
    if (dto.ward !== undefined) hotel.ward = dto.ward ?? null;
    if (dto.district !== undefined) hotel.district = dto.district ?? null;
    if (dto.city !== undefined) hotel.city = dto.city;
    if (dto.country !== undefined) hotel.country = dto.country;
    if (dto.latitude !== undefined) {
      hotel.latitude = this.decimalToString(dto.latitude);
    }
    if (dto.longitude !== undefined) {
      hotel.longitude = this.decimalToString(dto.longitude);
    }
    if (dto.check_in_time !== undefined) {
      hotel.check_in_time = dto.check_in_time ?? null;
    }
    if (dto.check_out_time !== undefined) {
      hotel.check_out_time = dto.check_out_time ?? null;
    }
  }

  private async loadActiveAmenities(
    manager: EntityManager,
    amenityIds: string[],
  ): Promise<AmenityEntity[]> {
    if (amenityIds.length === 0) {
      return [];
    }

    const amenities = await manager
      .getRepository(AmenityEntity)
      .createQueryBuilder('amenity')
      .innerJoinAndSelect('amenity.category', 'category')
      .where('amenity.id IN (:...amenityIds)', { amenityIds })
      .andWhere('category.deleted_at IS NULL')
      .getMany();

    if (amenities.length !== amenityIds.length) {
      throw new BadRequestException(
        this.i18n.t('errors.hotel.amenitiesUnavailable'),
      );
    }

    return amenities;
  }

  private includeImages(include?: string): boolean {
    return include === 'images';
  }

  private async loadImagesForHotels(
    hotelIds: string[],
  ): Promise<Map<string, HotelImageEntity[]>> {
    if (hotelIds.length === 0) {
      return new Map();
    }

    const images = await this.imageRepo.find({
      where: { hotel_id: In(hotelIds) },
      order: { display_order: 'ASC' },
      select: {
        id: true,
        hotel_id: true,
        image_url: true,
        is_thumbnail: true,
        display_order: true,
      },
    });

    const imagesByHotel = new Map<string, HotelImageEntity[]>();

    for (const image of images) {
      const hotelImages = imagesByHotel.get(image.hotel_id);

      if (hotelImages) {
        hotelImages.push(image);
      } else {
        imagesByHotel.set(image.hotel_id, [image]);
      }
    }

    return imagesByHotel;
  }

  // Loads the relation in one extra query instead of joining one-to-many in the
  // paginated query, which would duplicate hotel rows.
  private async attachImages(
    hotels: HotelEntity[],
    includeImages: boolean,
  ): Promise<void> {
    if (!includeImages || hotels.length === 0) {
      return;
    }

    const imagesByHotel = await this.loadImagesForHotels(
      hotels.map((hotel) => hotel.id),
    );

    for (const hotel of hotels) {
      hotel.images = imagesByHotel.get(hotel.id) ?? [];
    }
  }

  private async attachImagesToHotel(
    hotel: HotelEntity,
    includeImages: boolean,
  ): Promise<void> {
    if (!includeImages) {
      return;
    }

    hotel.images =
      (await this.loadImagesForHotels([hotel.id])).get(hotel.id) ?? [];
  }

  // One grouped aggregate query per page keeps public hotel listings free of
  // N+1 review queries.
  private async loadRatingSummaries(
    hotels: HotelEntity[],
  ): Promise<Map<string, HotelRatingAggregate>> {
    return this.reviewsService.getRatingSummaries(
      hotels.map((hotel) => hotel.id),
    );
  }

  private toPublicHotel(
    hotel: HotelEntity,
    rating?: HotelRatingAggregate,
  ): PublicHotelView {
    const view: PublicHotelView = {
      id: hotel.id,
      created_at: hotel.created_at,
      updated_at: hotel.updated_at,
      name: hotel.name,
      slug: hotel.slug,
      description: hotel.description,
      hotel_type: hotel.hotel_type,
      star_rating: hotel.star_rating,
      address: hotel.address,
      ward: hotel.ward,
      district: hotel.district,
      city: hotel.city,
      country: hotel.country,
      latitude: hotel.latitude,
      longitude: hotel.longitude,
      check_in_time: hotel.check_in_time,
      check_out_time: hotel.check_out_time,
      status: hotel.status,
      average_rating: rating?.average_rating ?? 0,
      total_reviews: rating?.total_reviews ?? 0,
    };

    if (hotel.amenities) {
      view.amenities = hotel.amenities.filter((amenity) =>
        Boolean(amenity.category),
      );
    }

    if (hotel.images) {
      view.images = hotel.images.map((image) =>
        HotelImageResponseDto.fromEntity(image),
      );
    }

    return view;
  }

  // ---------------------------------------------------------------------------
  // Partner hotel management
  // ---------------------------------------------------------------------------

  async create(
    createHotelDto: CreateHotelDto,
    requester: Requester,
  ): Promise<HotelEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);

    await this.assertSlugAvailable(createHotelDto.slug);

    const hotel = this.hotelRepo.create({
      partner_id: partner.id,
      name: createHotelDto.name,
      slug: createHotelDto.slug,
      description: createHotelDto.description ?? null,
      hotel_type: createHotelDto.hotel_type,
      star_rating: createHotelDto.star_rating ?? null,
      address: createHotelDto.address,
      ward: createHotelDto.ward ?? null,
      district: createHotelDto.district ?? null,
      city: createHotelDto.city,
      country: createHotelDto.country,
      latitude: this.decimalToString(createHotelDto.latitude),
      longitude: this.decimalToString(createHotelDto.longitude),
      check_in_time: createHotelDto.check_in_time ?? null,
      check_out_time: createHotelDto.check_out_time ?? null,
      status: HotelStatus.DRAFT,
      rejection_reason: null,
      approved_by_id: null,
      approved_at: null,
    });

    return this.saveHotel(hotel);
  }

  async findMine(
    query: QueryPartnerHotelDto,
    requester: Requester,
  ): Promise<PaginationResult<HotelEntity>> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);

    const qb = this.hotelRepo
      .createQueryBuilder('hotel')
      .where('hotel.partner_id = :partner_id', { partner_id: partner.id });

    this.applyHotelFilters(qb, query);

    if (query.status) {
      qb.andWhere('hotel.status = :status', { status: query.status });
    }

    this.applyHotelSort(qb, query);

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    await this.attachImages(result.items, this.includeImages(query.include));

    return result;
  }

  async findMineOne(
    id: string,
    requester: Requester,
    includeImages = false,
  ): Promise<HotelEntity> {
    const hotel = await this.findOwnedHotel(id, requester, true);

    await this.attachImagesToHotel(hotel, includeImages);

    return hotel;
  }

  async update(
    id: string,
    updateHotelDto: UpdateHotelDto,
    requester: Requester,
  ): Promise<HotelEntity> {
    const hotel = await this.findOwnedHotel(id, requester);

    this.assertHotelEditable(hotel);

    if (
      updateHotelDto.slug !== undefined &&
      updateHotelDto.slug !== hotel.slug
    ) {
      await this.assertSlugAvailable(updateHotelDto.slug, hotel.id);
    }

    this.applyUpdateFields(hotel, updateHotelDto);

    return this.saveHotel(hotel);
  }

  async remove(id: string, requester: Requester): Promise<null> {
    const hotel = await this.findOwnedHotel(id, requester);

    this.assertHotelStatus(
      hotel,
      [HotelStatus.DRAFT, HotelStatus.REJECTED],
      'delete',
    );

    // Soft delete only. Amenity rows are shared lookup data and stay intact.
    await this.hotelRepo.softDelete(hotel.id);

    return null;
  }

  async submit(id: string, requester: Requester): Promise<HotelEntity> {
    const hotel = await this.findOwnedHotel(id, requester);

    this.assertHotelStatus(
      hotel,
      [HotelStatus.DRAFT, HotelStatus.REJECTED],
      'submit',
    );
    this.assertHotelReadyForSubmission(hotel);

    hotel.status = HotelStatus.PENDING_APPROVAL;
    hotel.rejection_reason = null;

    return this.saveHotel(hotel);
  }

  async cancelSubmission(
    id: string,
    requester: Requester,
  ): Promise<HotelEntity> {
    const hotel = await this.findOwnedHotel(id, requester);

    this.assertHotelStatus(
      hotel,
      [HotelStatus.PENDING_APPROVAL],
      'cancelSubmission',
    );

    hotel.status = HotelStatus.DRAFT;

    return this.saveHotel(hotel);
  }

  // ---------------------------------------------------------------------------
  // Hotel amenities
  // ---------------------------------------------------------------------------

  async replaceAmenities(
    id: string,
    dto: UpdateHotelAmenitiesDto,
    requester: Requester,
  ): Promise<HotelEntity> {
    this.assertPartnerRole(requester);

    const suppliedIds = dto.amenity_ids ?? [];
    this.assertNoDuplicateAmenityIds(suppliedIds);

    const partner = await this.resolvePartner(requester);
    const amenityIds = this.dedupeAmenityIds(suppliedIds);

    return this.hotelRepo.manager.transaction(async (manager) => {
      const hotel = await this.findOwnedHotelWith(manager, id, partner.id);

      this.assertHotelEditable(hotel);

      const amenities = await this.loadActiveAmenities(manager, amenityIds);
      hotel.amenities = amenities;

      return this.saveHotelWith(manager, hotel);
    });
  }

  async addAmenities(
    id: string,
    dto: UpdateHotelAmenitiesDto,
    requester: Requester,
  ): Promise<HotelEntity> {
    this.assertPartnerRole(requester);

    const suppliedIds = dto.amenity_ids ?? [];
    this.assertNoDuplicateAmenityIds(suppliedIds);

    if (suppliedIds.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.hotel.amenityIdsRequired'),
      );
    }

    const partner = await this.resolvePartner(requester);

    return this.hotelRepo.manager.transaction(async (manager) => {
      const hotel = await this.findOwnedHotelWith(manager, id, partner.id);

      this.assertHotelEditable(hotel);

      const mergedIds = this.dedupeAmenityIds([
        ...hotel.amenities.map((amenity) => amenity.id),
        ...suppliedIds,
      ]);

      hotel.amenities = await this.loadActiveAmenities(manager, mergedIds);

      return this.saveHotelWith(manager, hotel);
    });
  }

  async removeAmenity(
    id: string,
    amenityId: string,
    requester: Requester,
  ): Promise<null> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);

    await this.hotelRepo.manager.transaction(async (manager) => {
      const hotel = await this.findOwnedHotelWith(manager, id, partner.id);

      this.assertHotelEditable(hotel);

      const isAttached = hotel.amenities.some(
        (amenity) => amenity.id === amenityId,
      );

      if (!isAttached) {
        throw new NotFoundException(
          this.i18n.t('errors.hotel.amenityNotAttached'),
        );
      }

      // Only the association is removed; the amenity record is untouched.
      hotel.amenities = hotel.amenities.filter(
        (amenity) => amenity.id !== amenityId,
      );

      await this.saveHotelWith(manager, hotel);
    });

    return null;
  }

  // ---------------------------------------------------------------------------
  // Admin moderation
  // ---------------------------------------------------------------------------

  async adminFindAll(
    query: QueryAdminHotelDto,
    requester: Requester,
  ): Promise<PaginationResult<HotelEntity>> {
    this.assertAdminRole(requester);

    const qb = this.hotelRepo
      .createQueryBuilder('hotel')
      .leftJoinAndSelect('hotel.partner', 'partner');

    this.applyHotelFilters(qb, query);

    if (query.status) {
      qb.andWhere('hotel.status = :status', { status: query.status });
    }

    if (query.partner_id) {
      qb.andWhere('hotel.partner_id = :partner_id', {
        partner_id: query.partner_id,
      });
    }

    this.applyHotelSort(qb, query);

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    await this.attachImages(result.items, this.includeImages(query.include));

    return result;
  }

  async adminFindOne(
    id: string,
    requester: Requester,
    includeImages = false,
  ): Promise<HotelEntity> {
    this.assertAdminRole(requester);

    const hotel = await this.findHotelById(id);

    await this.attachImagesToHotel(hotel, includeImages);

    return hotel;
  }

  async approve(id: string, requester: Requester): Promise<HotelEntity> {
    this.assertAdminRole(requester);

    const hotel = await this.findHotelById(id);

    this.assertHotelStatus(hotel, [HotelStatus.PENDING_APPROVAL], 'approve');
    this.assertHotelReadyForSubmission(hotel);

    hotel.status = HotelStatus.APPROVED;
    hotel.approved_by_id = requester.sub;
    hotel.approved_at = new Date();
    hotel.rejection_reason = null;

    return this.saveHotel(hotel);
  }

  async reject(
    id: string,
    dto: RejectHotelDto,
    requester: Requester,
  ): Promise<HotelEntity> {
    this.assertAdminRole(requester);

    const rejectionReason = dto.rejection_reason?.trim() ?? '';

    if (rejectionReason.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.hotel.rejectionReasonRequired'),
      );
    }

    const hotel = await this.findHotelById(id);

    this.assertHotelStatus(hotel, [HotelStatus.PENDING_APPROVAL], 'reject');

    hotel.status = HotelStatus.REJECTED;
    hotel.rejection_reason = rejectionReason;

    return this.saveHotel(hotel);
  }

  async suspend(id: string, requester: Requester): Promise<HotelEntity> {
    this.assertAdminRole(requester);

    const hotel = await this.findHotelById(id);

    this.assertHotelStatus(hotel, [HotelStatus.APPROVED], 'suspend');

    hotel.status = HotelStatus.SUSPENDED;

    return this.saveHotel(hotel);
  }

  async restore(id: string, requester: Requester): Promise<HotelEntity> {
    this.assertAdminRole(requester);

    const hotel = await this.findHotelById(id);

    this.assertHotelStatus(hotel, [HotelStatus.SUSPENDED], 'restore');

    hotel.status = HotelStatus.APPROVED;

    return this.saveHotel(hotel);
  }

  // ---------------------------------------------------------------------------
  // Public hotel discovery
  // ---------------------------------------------------------------------------

  async findPublicAll(
    query: QueryHotelDto,
  ): Promise<PaginationResult<PublicHotelView>> {
    const qb = this.hotelRepo
      .createQueryBuilder('hotel')
      .where('hotel.status = :status', { status: HotelStatus.APPROVED });

    this.applyHotelFilters(qb, query);
    this.applyHotelSort(qb, query);

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    await this.attachImages(result.items, this.includeImages(query.include));
    const ratings = await this.loadRatingSummaries(result.items);

    return {
      items: result.items.map((hotel) =>
        this.toPublicHotel(hotel, ratings.get(hotel.id)),
      ),
      meta: result.meta,
    };
  }

  // Stay-aware discovery. Without stay dates it behaves exactly like the
  // existing listing. With dates it returns only approved hotels that have at
  // least one active room type able to host every occupied night and the
  // requested occupancy/room count, using a single EXISTS query (no N+1).
  async searchAvailable(
    query: SearchHotelsDto,
  ): Promise<PaginationResult<PublicHotelView>> {
    const hasStayDates =
      query.check_in_date !== undefined || query.check_out_date !== undefined;

    if (!hasStayDates) {
      return this.findPublicAll(query);
    }

    if (!query.check_in_date || !query.check_out_date) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidDateRange'),
      );
    }

    const nights = resolveStayNights(query.check_in_date, query.check_out_date);

    if (nights.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidDateRange'),
      );
    }

    if (
      query.min_price !== undefined &&
      query.max_price !== undefined &&
      query.min_price > query.max_price
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidPriceRange'),
      );
    }

    const qb = this.hotelRepo
      .createQueryBuilder('hotel')
      .where('hotel.status = :status', { status: HotelStatus.APPROVED });

    this.applyHotelFilters(qb, query);

    const params: Record<string, unknown> = {
      stay_check_in: query.check_in_date,
      stay_check_out: query.check_out_date,
      stay_nights: nights.length,
      stay_rooms: query.rooms ?? 1,
      stay_adults: query.adults ?? 1,
      stay_children: query.children ?? 0,
    };

    let priceCondition = '';

    if (query.min_price !== undefined) {
      priceCondition += ' AND ri.price_per_night >= :stay_min_price';
      params.stay_min_price = String(query.min_price);
    }

    if (query.max_price !== undefined) {
      priceCondition += ' AND ri.price_per_night <= :stay_max_price';
      params.stay_max_price = String(query.max_price);
    }

    qb.andWhere(
      `EXISTS (
        SELECT 1 FROM room_types rt
        WHERE rt.hotel_id = hotel.id
          AND rt.deleted_at IS NULL
          AND rt.is_active = true
          AND rt.max_adults * :stay_rooms >= :stay_adults
          AND rt.max_children * :stay_rooms >= :stay_children
          AND (
            SELECT COUNT(*) FROM room_inventories ri
            WHERE ri.room_type_id = rt.id
              AND ri.deleted_at IS NULL
              AND ri.date >= :stay_check_in
              AND ri.date < :stay_check_out
              AND ri.is_closed = false
              AND ri.total_rooms - ri.reserved_rooms >= :stay_rooms${priceCondition}
          ) = :stay_nights
      )`,
      params,
    );

    if (query.sort_by === 'price') {
      const order = (query.order ?? 'ASC').toUpperCase() as 'ASC' | 'DESC';

      qb.orderBy(
        `(
          SELECT MIN(ri_sort.price_per_night)
          FROM room_types rt_sort
          INNER JOIN room_inventories ri_sort
            ON ri_sort.room_type_id = rt_sort.id
          WHERE rt_sort.hotel_id = hotel.id
            AND rt_sort.deleted_at IS NULL
            AND rt_sort.is_active = true
            AND ri_sort.deleted_at IS NULL
            AND ri_sort.date >= :stay_check_in
            AND ri_sort.date < :stay_check_out
            AND ri_sort.is_closed = false
            AND ri_sort.total_rooms - ri_sort.reserved_rooms >= :stay_rooms
            AND rt_sort.max_adults * :stay_rooms >= :stay_adults
            AND rt_sort.max_children * :stay_rooms >= :stay_children${priceCondition}
        )`,
        order,
        'NULLS LAST',
      ).addOrderBy('hotel.created_at', 'DESC');
    } else {
      this.applyHotelSort(qb, query);
    }

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    await this.attachImages(result.items, this.includeImages(query.include));
    const ratings = await this.loadRatingSummaries(result.items);

    return {
      items: result.items.map((hotel) =>
        this.toPublicHotel(hotel, ratings.get(hotel.id)),
      ),
      meta: result.meta,
    };
  }

  async findPublicOne(
    slug: string,
    includeImages = false,
  ): Promise<PublicHotelView> {
    const hotel = await this.hotelRepo
      .createQueryBuilder('hotel')
      .leftJoinAndSelect(
        'hotel.amenities',
        'amenity',
        'amenity.deleted_at IS NULL',
      )
      .leftJoinAndSelect(
        'amenity.category',
        'category',
        'category.deleted_at IS NULL',
      )
      .where('hotel.slug = :slug', { slug })
      .andWhere('hotel.status = :status', { status: HotelStatus.APPROVED })
      .getOne();

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    await this.attachImagesToHotel(hotel, includeImages);
    const ratings = await this.loadRatingSummaries([hotel]);

    return this.toPublicHotel(hotel, ratings.get(hotel.id));
  }

  async findPublicAmenities(slug: string): Promise<AmenityEntity[]> {
    const hotel = await this.hotelRepo.findOne({
      where: { slug, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return this.amenityRepo
      .createQueryBuilder('amenity')
      .innerJoin('amenity.hotels', 'hotel')
      .innerJoinAndSelect('amenity.category', 'category')
      .where('hotel.id = :hotelId', { hotelId: hotel.id })
      .andWhere('hotel.status = :status', { status: HotelStatus.APPROVED })
      .andWhere('hotel.deleted_at IS NULL')
      .andWhere('category.deleted_at IS NULL')
      .orderBy('amenity.name_en', 'ASC')
      .getMany();
  }
}
