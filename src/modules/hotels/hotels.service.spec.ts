import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { HotelImageEntity } from '../hotel-images/entities/hotel-image.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { ReviewsService } from '../reviews/reviews.service.js';
import type { CreateHotelDto } from './dto/create-hotel.dto.js';
import type { QueryAdminHotelDto } from './dto/query-admin-hotel.dto.js';
import type { QueryHotelDto } from './dto/query-hotel.dto.js';
import type { QueryPartnerHotelDto } from './dto/query-partner-hotel.dto.js';
import type { UpdateHotelAmenitiesDto } from './dto/update-hotel-amenities.dto.js';
import type { UpdateHotelDto } from './dto/update-hotel.dto.js';
import { HotelEntity } from './entities/hotel.entity.js';
import { HotelsService } from './hotels.service.js';

type QueryBuilderMock = {
  innerJoin: ReturnType<typeof vi.fn>;
  innerJoinAndSelect: ReturnType<typeof vi.fn>;
  leftJoinAndSelect: ReturnType<typeof vi.fn>;
  where: ReturnType<typeof vi.fn>;
  andWhere: ReturnType<typeof vi.fn>;
  orderBy: ReturnType<typeof vi.fn>;
  skip: ReturnType<typeof vi.fn>;
  take: ReturnType<typeof vi.fn>;
  getOne: ReturnType<typeof vi.fn>;
  getMany: ReturnType<typeof vi.fn>;
  getManyAndCount: ReturnType<typeof vi.fn>;
};

function makeQueryBuilder(): QueryBuilderMock {
  const qb = {
    innerJoin: vi.fn(),
    innerJoinAndSelect: vi.fn(),
    leftJoinAndSelect: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getOne: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  } as QueryBuilderMock;

  for (const method of Object.values(qb)) {
    method.mockReturnValue(qb);
  }

  return qb;
}

const makeAmenity = (overrides: Partial<AmenityEntity> = {}): AmenityEntity =>
  ({
    id: 'amenity-1',
    category_id: 'category-1',
    name_en: 'Wi-Fi',
    name_vi: 'Wi-Fi',
    slug: 'wifi',
    icon: 'wifi',
    category: {
      id: 'category-1',
      name_en: 'Internet',
      name_vi: 'Internet',
      slug: 'internet',
      icon: 'wifi',
      display_order: 0,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-01T00:00:00.000Z'),
    },
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as AmenityEntity;

const makePartner = (overrides: Partial<PartnerEntity> = {}): PartnerEntity =>
  ({
    id: 'partner-1',
    user_id: 'user-1',
    business_name: 'Sunrise Group',
    business_phone: null,
    business_email: null,
    tax_code: null,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as PartnerEntity;

const makeHotel = (overrides: Partial<HotelEntity> = {}): HotelEntity =>
  ({
    id: 'hotel-1',
    partner_id: 'partner-1',
    approved_by_id: null,
    approved_at: null,
    name: 'Sunrise Hotel',
    slug: 'sunrise-hotel',
    description: 'A comfortable hotel',
    hotel_type: 'HOTEL',
    star_rating: 4,
    address: '123 Nguyen Hue',
    ward: 'Ben Nghe',
    district: 'District 1',
    city: 'Ho Chi Minh City',
    country: 'Vietnam',
    latitude: '10.7769000',
    longitude: '106.7009000',
    check_in_time: '14:00',
    check_out_time: '12:00',
    status: HotelStatus.DRAFT,
    rejection_reason: null,
    amenities: [],
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as HotelEntity;

const makeHotelImage = (
  overrides: Partial<HotelImageEntity> = {},
): HotelImageEntity =>
  ({
    id: 'image-1',
    hotel_id: 'hotel-1',
    image_url: 'https://example.com/image-1.jpg',
    is_thumbnail: true,
    display_order: 0,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as HotelImageEntity;

const validCreateDto = (): CreateHotelDto => ({
  name: 'Sunrise Hotel',
  slug: 'sunrise-hotel',
  description: 'A comfortable hotel',
  hotel_type: 'HOTEL',
  star_rating: 4,
  address: '123 Nguyen Hue',
  city: 'Ho Chi Minh City',
  country: 'Vietnam',
});

describe('HotelsService', () => {
  let service: HotelsService;
  let partner: PartnerEntity;
  let hotel: HotelEntity;
  let approvedHotel: HotelEntity;
  let pendingHotel: HotelEntity;
  let suspendedHotel: HotelEntity;
  let amenity1: AmenityEntity;
  let amenity2: AmenityEntity;

  const requester = {
    sub: 'user-1',
    roles: [RoleEnum.PARTNER],
  };
  const admin = {
    sub: 'admin-1',
    roles: [RoleEnum.ADMIN],
  };

  const hotelQueryBuilder = makeQueryBuilder();
  const publicAmenityQueryBuilder = makeQueryBuilder();
  const amenityTxQueryBuilder = makeQueryBuilder();

  const hotelRepo = {
    create: vi.fn(),
    save: vi.fn(),
    exists: vi.fn(),
    findOne: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => hotelQueryBuilder),
    manager: {
      transaction: vi.fn(),
    },
  };

  const partnerRepo = {
    findOne: vi.fn(),
  };

  const amenityRepo = {
    createQueryBuilder: vi.fn(() => publicAmenityQueryBuilder),
  };

  const imageRepo = {
    find: vi.fn(),
  };

  const reviewsService = {
    getRatingSummaries: vi.fn(async () => new Map()),
  };

  const hotelTxRepo = {
    findOne: vi.fn(),
    save: vi.fn(),
  };

  const amenityTxRepo = {
    createQueryBuilder: vi.fn(() => amenityTxQueryBuilder),
  };

  const manager = {
    getRepository: vi.fn((entity: unknown) =>
      entity === HotelEntity ? hotelTxRepo : amenityTxRepo,
    ),
  };

  hotelRepo.manager.transaction.mockImplementation(
    async (callback: (entityManager: unknown) => Promise<unknown>) =>
      callback(manager),
  );

  beforeEach(async () => {
    vi.clearAllMocks();

    partner = makePartner();
    hotel = makeHotel();
    approvedHotel = makeHotel({ status: HotelStatus.APPROVED });
    pendingHotel = makeHotel({ status: HotelStatus.PENDING_APPROVAL });
    suspendedHotel = makeHotel({ status: HotelStatus.SUSPENDED });
    amenity1 = makeAmenity();
    amenity2 = makeAmenity({
      id: 'amenity-2',
      name_en: 'Parking',
      name_vi: 'Bai do xe',
      slug: 'parking',
    });

    for (const qb of [
      hotelQueryBuilder,
      publicAmenityQueryBuilder,
      amenityTxQueryBuilder,
    ]) {
      for (const method of Object.values(qb)) {
        method.mockReturnValue(qb);
      }
    }

    hotelQueryBuilder.getOne.mockResolvedValue(hotel);
    hotelQueryBuilder.getMany.mockResolvedValue([hotel]);
    hotelQueryBuilder.getManyAndCount.mockResolvedValue([[hotel], 1]);

    publicAmenityQueryBuilder.getMany.mockResolvedValue([amenity1]);

    amenityTxQueryBuilder.getMany.mockResolvedValue([amenity1, amenity2]);

    hotelRepo.create.mockImplementation((data: Partial<HotelEntity>) =>
      makeHotel(data),
    );
    hotelRepo.save.mockImplementation(async (item: HotelEntity) => item);
    hotelRepo.exists.mockResolvedValue(false);
    hotelRepo.findOne.mockResolvedValue(hotel);
    hotelRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    partnerRepo.findOne.mockResolvedValue(partner);

    imageRepo.find.mockResolvedValue([]);

    hotelTxRepo.findOne.mockResolvedValue(makeHotel({ amenities: [amenity1] }));
    hotelTxRepo.save.mockImplementation(async (item: HotelEntity) => item);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HotelsService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        { provide: getRepositoryToken(HotelEntity), useValue: hotelRepo },
        { provide: getRepositoryToken(PartnerEntity), useValue: partnerRepo },
        { provide: getRepositoryToken(AmenityEntity), useValue: amenityRepo },
        { provide: getRepositoryToken(HotelImageEntity), useValue: imageRepo },
        { provide: ReviewsService, useValue: reviewsService },
      ],
    }).compile();

    service = module.get<HotelsService>(HotelsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates a draft owned by the authenticated partner', async () => {
      const result = await service.create(validCreateDto(), requester);

      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(hotelRepo.exists).toHaveBeenCalledWith({
        where: { slug: 'sunrise-hotel' },
      });
      expect(hotelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          partner_id: 'partner-1',
          status: HotelStatus.DRAFT,
          rejection_reason: null,
          approved_by_id: null,
          approved_at: null,
        }),
      );
      expect(result.status).toBe(HotelStatus.DRAFT);
    });

    it('ignores a client-supplied partner_id', async () => {
      const dto = Object.assign(validCreateDto(), {
        partner_id: 'partner-2',
      }) as CreateHotelDto;

      await service.create(dto, requester);

      expect(hotelRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ partner_id: 'partner-1' }),
      );
      expect(hotelRepo.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ partner_id: 'partner-2' }),
      );
    });

    it('rejects a user without a partner profile', async () => {
      partnerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create(validCreateDto(), requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(hotelRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a user without the PARTNER role', async () => {
      await expect(
        service.create(validCreateDto(), {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a slug used by an active hotel', async () => {
      hotelRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.create(validCreateDto(), requester),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(hotelRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('findMine', () => {
    it("lists only the authenticated partner's hotels", async () => {
      const result = await service.findMine(
        { page: 1, limit: 10 } as QueryPartnerHotelDto,
        requester,
      );

      expect(hotelQueryBuilder.where).toHaveBeenCalledWith(
        'hotel.partner_id = :partner_id',
        { partner_id: 'partner-1' },
      );
      expect(hotelQueryBuilder.orderBy).toHaveBeenCalledWith(
        'hotel.created_at',
        'DESC',
      );
      expect(result.items).toEqual([hotel]);
    });

    it('filters by keyword, city, type, stars and amenities', async () => {
      await service.findMine(
        {
          page: 1,
          limit: 10,
          keyword: 'sun',
          city: 'Ho Chi Minh City',
          hotel_type: 'HOTEL',
          star_rating: 4,
          amenity_ids: ['amenity-1', 'amenity-2'],
          status: HotelStatus.DRAFT,
        } as QueryPartnerHotelDto,
        requester,
      );

      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.name ILIKE :keyword',
        { keyword: '%sun%' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.city ILIKE :city',
        { city: 'Ho Chi Minh City' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.hotel_type ILIKE :hotel_type',
        { hotel_type: 'HOTEL' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.star_rating = :star_rating',
        { star_rating: 4 },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('EXISTS'),
        { amenity_id_0: 'amenity-1' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('EXISTS'),
        { amenity_id_1: 'amenity-2' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.status = :status',
        { status: HotelStatus.DRAFT },
      );
    });

    it('does not load images unless they are requested', async () => {
      const result = await service.findMine(
        { page: 1, limit: 10 } as QueryPartnerHotelDto,
        requester,
      );

      expect(imageRepo.find).not.toHaveBeenCalled();
      expect(result.items[0].images).toBeUndefined();
    });

    it('loads the images of the page in one query when requested', async () => {
      const images = [
        makeHotelImage(),
        makeHotelImage({ id: 'image-2', display_order: 1 }),
      ];
      imageRepo.find.mockResolvedValueOnce(images);

      const result = await service.findMine(
        {
          page: 1,
          limit: 10,
          include: 'images',
        } as QueryPartnerHotelDto,
        requester,
      );

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(result.items[0].images).toEqual(images);
    });
  });

  describe('findMineOne', () => {
    it("returns the partner's own hotel", async () => {
      const result = await service.findMineOne('hotel-1', requester);

      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', partner_id: 'partner-1' },
        relations: { amenities: { category: true } },
      });
      expect(result).toBe(hotel);
    });

    it("does not expose another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findMineOne('hotel-2', requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('loads images for the partner hotel when requested', async () => {
      const image = makeHotelImage();
      imageRepo.find.mockResolvedValueOnce([image]);

      const result = await service.findMineOne('hotel-1', requester, true);

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(result.images).toEqual([image]);
    });
  });

  describe('update', () => {
    it('updates editable fields of a DRAFT hotel without changing status', async () => {
      const dto: UpdateHotelDto = { name: 'Sunrise Hotel 2' };

      const result = await service.update('hotel-1', dto, requester);

      expect(hotelRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Sunrise Hotel 2',
          status: HotelStatus.DRAFT,
        }),
      );
      expect(result.name).toBe('Sunrise Hotel 2');
    });

    it('allows editing a REJECTED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.REJECTED }),
      );

      await service.update(
        'hotel-1',
        { city: 'Ha Noi' } as UpdateHotelDto,
        requester,
      );

      expect(hotelRepo.save).toHaveBeenCalled();
    });

    it('rejects updates to an APPROVED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      await expect(
        service.update('hotel-1', { name: 'New' } as UpdateHotelDto, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelRepo.save).not.toHaveBeenCalled();
    });

    it('checks slug uniqueness when the slug changes', async () => {
      await service.update(
        'hotel-1',
        { slug: 'new-slug' } as UpdateHotelDto,
        requester,
      );

      expect(hotelRepo.exists).toHaveBeenCalledWith({
        where: { slug: 'new-slug', id: expect.anything() },
      });
    });

    it('rejects a slug used by another active hotel', async () => {
      hotelRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.update(
          'hotel-1',
          { slug: 'taken' } as UpdateHotelDto,
          requester,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(hotelRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft deletes a DRAFT hotel', async () => {
      const result = await service.remove('hotel-1', requester);

      expect(hotelRepo.softDelete).toHaveBeenCalledWith('hotel-1');
      expect(result).toBeNull();
    });

    it('rejects deleting an APPROVED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      await expect(service.remove('hotel-1', requester)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(hotelRepo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('submit', () => {
    it('submits a DRAFT hotel and clears the rejection reason', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ rejection_reason: 'Old reason' }),
      );

      const result = await service.submit('hotel-1', requester);

      expect(hotelRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: HotelStatus.PENDING_APPROVAL,
          rejection_reason: null,
        }),
      );
      expect(result.status).toBe(HotelStatus.PENDING_APPROVAL);
    });

    it('rejects submitting an APPROVED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      await expect(service.submit('hotel-1', requester)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects submitting incomplete hotel information', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(makeHotel({ name: '   ' }));

      await expect(service.submit('hotel-1', requester)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(hotelRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('cancelSubmission', () => {
    it('returns a pending hotel to DRAFT', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(pendingHotel);

      const result = await service.cancelSubmission('hotel-1', requester);

      expect(result.status).toBe(HotelStatus.DRAFT);
      expect(hotelRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: HotelStatus.DRAFT }),
      );
    });

    it('rejects cancelling an approved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      await expect(
        service.cancelSubmission('hotel-1', requester),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('admin moderation', () => {
    it('approves a pending hotel with admin and timestamp', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(pendingHotel);

      const result = await service.approve('hotel-1', admin);

      expect(result.status).toBe(HotelStatus.APPROVED);
      expect(result.approved_by_id).toBe('admin-1');
      expect(result.approved_at).toBeInstanceOf(Date);
      expect(result.rejection_reason).toBeNull();
    });

    it('rejects a pending hotel with a trimmed reason', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(pendingHotel);

      const result = await service.reject(
        'hotel-1',
        { rejection_reason: '  Photos are missing  ' },
        admin,
      );

      expect(result.status).toBe(HotelStatus.REJECTED);
      expect(result.rejection_reason).toBe('Photos are missing');
      expect(result.approved_by_id).toBeNull();
      expect(result.approved_at).toBeNull();
    });

    it('rejects an empty rejection reason', async () => {
      await expect(
        service.reject('hotel-1', { rejection_reason: '   ' }, admin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelRepo.save).not.toHaveBeenCalled();
    });

    it('rejects approving an already approved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      await expect(service.approve('hotel-1', admin)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('suspends an approved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(approvedHotel);

      const result = await service.suspend('hotel-1', admin);

      expect(result.status).toBe(HotelStatus.SUSPENDED);
    });

    it('restores a suspended hotel to APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(suspendedHotel);

      const result = await service.restore('hotel-1', admin);

      expect(result.status).toBe(HotelStatus.APPROVED);
    });

    it('rejects moderation by a non-admin', async () => {
      await expect(
        service.adminFindOne('hotel-1', requester),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lists hotels with moderation filters', async () => {
      await service.adminFindAll(
        {
          page: 1,
          limit: 10,
          status: HotelStatus.PENDING_APPROVAL,
          partner_id: 'partner-1',
        } as QueryAdminHotelDto,
        admin,
      );

      expect(hotelQueryBuilder.leftJoinAndSelect).toHaveBeenCalledWith(
        'hotel.partner',
        'partner',
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.status = :status',
        { status: HotelStatus.PENDING_APPROVAL },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.partner_id = :partner_id',
        { partner_id: 'partner-1' },
      );
    });

    it('includes images on admin detail when requested', async () => {
      const image = makeHotelImage();
      hotelRepo.findOne.mockResolvedValueOnce(hotel);
      imageRepo.find.mockResolvedValueOnce([image]);

      const result = await service.adminFindOne('hotel-1', admin, true);

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(result.images).toEqual([image]);
    });
  });

  describe('public discovery', () => {
    it('lists only approved hotels and hides moderation fields', async () => {
      hotelQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [approvedHotel],
        1,
      ]);

      const result = await service.findPublicAll({
        page: 1,
        limit: 10,
      } as QueryHotelDto);

      expect(hotelQueryBuilder.where).toHaveBeenCalledWith(
        'hotel.status = :status',
        { status: HotelStatus.APPROVED },
      );
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).not.toHaveProperty('rejection_reason');
      expect(result.items[0]).not.toHaveProperty('approved_by_id');
      expect(result.items[0]).not.toHaveProperty('approved_at');
      expect(result.items[0]).not.toHaveProperty('partner_id');
      expect(result.items[0].name).toBe('Sunrise Hotel');
    });

    it('does not load images when they are not requested', async () => {
      hotelQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [approvedHotel],
        1,
      ]);

      await service.findPublicAll({
        page: 1,
        limit: 10,
      } as QueryHotelDto);

      expect(imageRepo.find).not.toHaveBeenCalled();
    });

    it('includes only public image fields when requested', async () => {
      const image = makeHotelImage();
      hotelQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [approvedHotel],
        1,
      ]);
      imageRepo.find.mockResolvedValueOnce([image]);

      const result = await service.findPublicAll({
        page: 1,
        limit: 10,
        include: 'images',
      } as QueryHotelDto);

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(result.items[0].images).toEqual([
        {
          id: 'image-1',
          image_url: 'https://example.com/image-1.jpg',
          is_thumbnail: true,
          display_order: 0,
        },
      ]);
      expect(result.items[0].images?.[0]).not.toHaveProperty('hotel_id');
    });

    it('keeps pagination metadata and loads one image query per page', async () => {
      const secondHotel = makeHotel({ id: 'hotel-2' });
      hotelQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [approvedHotel, secondHotel],
        5,
      ]);
      imageRepo.find.mockResolvedValueOnce([
        makeHotelImage(),
        makeHotelImage({
          id: 'image-2',
          hotel_id: 'hotel-2',
          display_order: 1,
        }),
      ]);

      const result = await service.findPublicAll({
        page: 2,
        limit: 2,
        include: 'images',
      } as QueryHotelDto);

      expect(hotelQueryBuilder.skip).toHaveBeenCalledWith(2);
      expect(hotelQueryBuilder.take).toHaveBeenCalledWith(2);
      expect(result.meta).toEqual({
        page: 2,
        limit: 2,
        total: 5,
        total_pages: 3,
      });
      expect(result.items).toHaveLength(2);
      expect(imageRepo.find).toHaveBeenCalledTimes(1);
    });

    it('applies public search and filters', async () => {
      await service.findPublicAll({
        page: 1,
        limit: 10,
        keyword: 'sun',
        city: 'Ho Chi Minh City',
        district: 'District 1',
        hotel_type: 'HOTEL',
        star_rating: 4,
        amenity_ids: ['amenity-1'],
      } as QueryHotelDto);

      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.name ILIKE :keyword',
        { keyword: '%sun%' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.city ILIKE :city',
        { city: 'Ho Chi Minh City' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.district ILIKE :district',
        { district: 'District 1' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.hotel_type ILIKE :hotel_type',
        { hotel_type: 'HOTEL' },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        'hotel.star_rating = :star_rating',
        { star_rating: 4 },
      );
      expect(hotelQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('EXISTS'),
        { amenity_id_0: 'amenity-1' },
      );
    });

    it('rejects an unsupported public sort field', async () => {
      await expect(
        service.findPublicAll({
          page: 1,
          limit: 10,
          sort_by: 'rejection_reason',
        } as unknown as QueryHotelDto),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('attaches the rating summary to the public hotel detail', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      reviewsService.getRatingSummaries.mockResolvedValueOnce(
        new Map([
          ['hotel-1', { average_rating: 4.6, total_reviews: 125 }],
        ]),
      );

      const result = await service.findPublicOne('sunrise-hotel');

      expect(result.average_rating).toBe(4.6);
      expect(result.total_reviews).toBe(125);
    });

    it('loads rating summaries for a whole listing page in one query', async () => {
      hotelQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [approvedHotel],
        1,
      ]);
      reviewsService.getRatingSummaries.mockResolvedValueOnce(
        new Map([
          ['hotel-1', { average_rating: 4.6, total_reviews: 125 }],
        ]),
      );

      const result = await service.findPublicAll({
        page: 1,
        limit: 10,
      } as QueryHotelDto);

      expect(reviewsService.getRatingSummaries).toHaveBeenCalledTimes(1);
      expect(reviewsService.getRatingSummaries).toHaveBeenCalledWith([
        'hotel-1',
      ]);
      expect(result.items[0].average_rating).toBe(4.6);
      expect(result.items[0].total_reviews).toBe(125);
    });

    it('returns an approved hotel by slug without moderation fields', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED, amenities: [amenity1] }),
      );

      const result = await service.findPublicOne('sunrise-hotel');

      expect(result.name).toBe('Sunrise Hotel');
      expect(result).not.toHaveProperty('rejection_reason');
      expect(result.amenities).toEqual([amenity1]);
    });

    it('includes images on the hotel detail only when requested', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED, amenities: [amenity1] }),
      );
      imageRepo.find.mockResolvedValueOnce([makeHotelImage()]);

      const result = await service.findPublicOne('sunrise-hotel', true);

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(result.images).toEqual([
        {
          id: 'image-1',
          image_url: 'https://example.com/image-1.jpg',
          is_thumbnail: true,
          display_order: 0,
        },
      ]);
    });

    it('does not load images on the hotel detail unless requested', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED, amenities: [amenity1] }),
      );

      const result = await service.findPublicOne('sunrise-hotel');

      expect(imageRepo.find).not.toHaveBeenCalled();
      expect(result.images).toBeUndefined();
    });

    it('hides amenities whose category was soft deleted', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(
        makeHotel({
          status: HotelStatus.APPROVED,
          amenities: [makeAmenity({ category: undefined })],
        }),
      );

      const result = await service.findPublicOne('sunrise-hotel');

      expect(result.amenities).toEqual([]);
    });

    it('throws NotFound for a hotel that is not publicly available', async () => {
      hotelQueryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(service.findPublicOne('draft-hotel')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns active amenities of an approved hotel', async () => {
      const result = await service.findPublicAmenities('sunrise-hotel');

      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { slug: 'sunrise-hotel', status: HotelStatus.APPROVED },
        select: { id: true },
      });
      expect(publicAmenityQueryBuilder.innerJoin).toHaveBeenCalledWith(
        'amenity.hotels',
        'hotel',
      );
      expect(publicAmenityQueryBuilder.andWhere).toHaveBeenCalledWith(
        'category.deleted_at IS NULL',
      );
      expect(result).toEqual([amenity1]);
    });

    it('throws NotFound for amenities of an unavailable hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicAmenities('draft-hotel'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(amenityRepo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('hotel amenities', () => {
    it('replaces all amenities of an editable hotel', async () => {
      const dto = {
        amenity_ids: ['amenity-1', 'amenity-2'],
      } as UpdateHotelAmenitiesDto;

      const result = await service.replaceAmenities('hotel-1', dto, requester);

      expect(hotelRepo.manager.transaction).toHaveBeenCalled();
      expect(hotelTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ amenities: [amenity1, amenity2] }),
      );
      expect(result.amenities).toEqual([amenity1, amenity2]);
    });

    it('clears all amenities when an empty list is supplied', async () => {
      await service.replaceAmenities('hotel-1', { amenity_ids: [] }, requester);

      expect(amenityTxRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(hotelTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ amenities: [] }),
      );
    });

    it('adds amenities without removing existing ones', async () => {
      const result = await service.addAmenities(
        'hotel-1',
        { amenity_ids: ['amenity-2'] },
        requester,
      );

      expect(hotelTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ amenities: [amenity1, amenity2] }),
      );
      expect(result.amenities.map((amenity) => amenity.id)).toEqual([
        'amenity-1',
        'amenity-2',
      ]);
    });

    it('rejects adding an empty amenity list', async () => {
      await expect(
        service.addAmenities('hotel-1', { amenity_ids: [] }, requester),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('removes one association without deleting the amenity', async () => {
      hotelTxRepo.findOne.mockResolvedValueOnce(
        makeHotel({ amenities: [amenity1, amenity2] }),
      );

      const result = await service.removeAmenity(
        'hotel-1',
        'amenity-1',
        requester,
      );

      expect(hotelTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ amenities: [amenity2] }),
      );
      expect(amenityRepo).not.toHaveProperty('softDelete');
      expect(amenityRepo).not.toHaveProperty('delete');
      expect(result).toBeNull();
    });

    it('rejects removing an amenity that is not attached', async () => {
      hotelTxRepo.findOne.mockResolvedValueOnce(
        makeHotel({ amenities: [amenity2] }),
      );

      await expect(
        service.removeAmenity('hotel-1', 'amenity-1', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(hotelTxRepo.save).not.toHaveBeenCalled();
    });

    it('rejects duplicate amenity IDs', async () => {
      await expect(
        service.replaceAmenities(
          'hotel-1',
          { amenity_ids: ['amenity-1', 'amenity-1'] },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects nonexistent or soft-deleted amenities', async () => {
      amenityTxQueryBuilder.getMany.mockResolvedValueOnce([amenity1]);

      await expect(
        service.replaceAmenities(
          'hotel-1',
          { amenity_ids: ['amenity-1', 'deleted-amenity'] },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelTxRepo.save).not.toHaveBeenCalled();
    });

    it('rejects amenities whose category is soft deleted', async () => {
      amenityTxQueryBuilder.getMany.mockResolvedValueOnce([]);

      await expect(
        service.replaceAmenities(
          'hotel-1',
          { amenity_ids: ['amenity-1'] },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(amenityTxQueryBuilder.andWhere).toHaveBeenCalledWith(
        'category.deleted_at IS NULL',
      );
    });

    it("rejects amenity changes on another partner's hotel", async () => {
      hotelTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.replaceAmenities(
          'hotel-2',
          { amenity_ids: ['amenity-1'] },
          requester,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects amenity changes on an APPROVED hotel', async () => {
      hotelTxRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED, amenities: [] }),
      );

      await expect(
        service.replaceAmenities(
          'hotel-1',
          { amenity_ids: ['amenity-1'] },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelTxRepo.save).not.toHaveBeenCalled();
    });
  });
});
