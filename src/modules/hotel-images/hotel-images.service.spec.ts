import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import type { CreateHotelImageDto } from './dto/create-hotel-image.dto.js';
import type { UpdateHotelImageDto } from './dto/update-hotel-image.dto.js';
import { HotelImageEntity } from './entities/hotel-image.entity.js';
import { HotelImagesService } from './hotel-images.service.js';

const makeImage = (
  overrides: Partial<HotelImageEntity> = {},
): HotelImageEntity =>
  ({
    id: 'image-1',
    hotel_id: 'hotel-1',
    image_url: 'https://example.com/image-1.jpg',
    is_thumbnail: false,
    display_order: 0,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as HotelImageEntity;

const makeHotel = (overrides: Partial<HotelEntity> = {}): HotelEntity =>
  ({
    id: 'hotel-1',
    ...overrides,
  }) as HotelEntity;

const makePartner = (overrides: Partial<PartnerEntity> = {}): PartnerEntity =>
  ({
    id: 'partner-1',
    user_id: 'user-1',
    ...overrides,
  }) as PartnerEntity;

describe('HotelImagesService', () => {
  let service: HotelImagesService;

  const requester = {
    sub: 'user-1',
    roles: [RoleEnum.PARTNER],
  };
  const admin = {
    sub: 'admin-1',
    roles: [RoleEnum.ADMIN],
  };

  const imageTxRepo = {
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
  };

  const imageRepo = {
    find: vi.fn(),
    save: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(() => imageTxRepo),
    },
  };

  const hotelRepo = {
    findOne: vi.fn(),
  };

  const partnerRepo = {
    findOne: vi.fn(),
  };

  const manager = {
    getRepository: vi.fn(() => imageTxRepo),
  };

  imageRepo.manager.transaction.mockImplementation(
    async (callback: (entityManager: unknown) => Promise<unknown>) =>
      callback(manager),
  );

  beforeEach(async () => {
    vi.resetAllMocks();

    imageRepo.manager.transaction.mockImplementation(
      async (callback: (entityManager: unknown) => Promise<unknown>) =>
        callback(manager),
    );
    imageRepo.manager.getRepository.mockReturnValue(imageTxRepo);
    manager.getRepository.mockReturnValue(imageTxRepo);

    imageRepo.find.mockResolvedValue([]);
    imageRepo.save.mockImplementation(async (image: HotelImageEntity) => image);
    hotelRepo.findOne.mockResolvedValue(makeHotel());
    partnerRepo.findOne.mockResolvedValue(makePartner());
    imageTxRepo.findOne.mockResolvedValue(makeImage());
    imageTxRepo.create.mockImplementation((data: Partial<HotelImageEntity>) =>
      makeImage(data),
    );
    imageTxRepo.save.mockImplementation(
      async (image: HotelImageEntity) => image,
    );
    imageTxRepo.update.mockResolvedValue({ affected: 1, raw: [] });
    imageTxRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HotelImagesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(HotelImageEntity),
          useValue: imageRepo,
        },
        { provide: getRepositoryToken(HotelEntity), useValue: hotelRepo },
        { provide: getRepositoryToken(PartnerEntity), useValue: partnerRepo },
      ],
    }).compile();

    service = module.get<HotelImagesService>(HotelImagesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    const customer = {
      sub: 'customer-1',
      roles: [RoleEnum.CUSTOMER],
    };
    const otherPartnerHotelId = 'hotel-2';

    const mockHotels = (...hotels: HotelEntity[]): void => {
      hotelRepo.findOne.mockImplementation(
        async (options: { where?: Record<string, unknown> }) => {
          if (!options.where) {
            return null;
          }

          return (
            hotels.find((hotel) =>
              Object.entries(options.where ?? {}).every(
                ([key, value]) =>
                  (hotel as unknown as Record<string, unknown>)[key] === value,
              ),
            ) ?? null
          );
        },
      );
    };

    const approvedHotel = (): HotelEntity =>
      makeHotel({
        id: 'hotel-1',
        partner_id: 'partner-1',
        status: HotelStatus.APPROVED,
      });

    it('returns public images of an approved hotel to an unauthenticated visitor', async () => {
      const first = makeImage({ display_order: 0 });
      const second = makeImage({
        id: 'image-2',
        image_url: 'https://example.com/image-2.jpg',
        display_order: 1,
      });
      mockHotels(approvedHotel());
      imageRepo.find.mockResolvedValueOnce([first, second]);

      const result = await service.findAll('hotel-1');

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', status: HotelStatus.APPROVED },
        select: { id: true },
      });
      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { hotel_id: 'hotel-1' },
        order: { display_order: 'ASC' },
      });
      expect(result).toEqual([
        {
          id: 'image-1',
          image_url: 'https://example.com/image-1.jpg',
          is_thumbnail: false,
          display_order: 0,
        },
        {
          id: 'image-2',
          image_url: 'https://example.com/image-2.jpg',
          is_thumbnail: false,
          display_order: 1,
        },
      ]);
    });

    it.each([
      HotelStatus.DRAFT,
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.REJECTED,
      HotelStatus.SUSPENDED,
    ])(
      'hides a %s hotel from an unauthenticated visitor',
      async (status) => {
        mockHotels(
          makeHotel({ id: 'hotel-1', partner_id: 'partner-1', status }),
        );

        await expect(service.findAll('hotel-1')).rejects.toBeInstanceOf(
          NotFoundException,
        );

        expect(imageRepo.find).not.toHaveBeenCalled();
      },
    );

    it('returns not found for a nonexistent hotel', async () => {
      mockHotels();

      await expect(service.findAll('missing-hotel')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(imageRepo.find).not.toHaveBeenCalled();
    });

    it('lets a customer list images of an approved hotel only', async () => {
      mockHotels(approvedHotel());
      imageRepo.find.mockResolvedValueOnce([makeImage()]);

      const result = await service.findAll('hotel-1', customer);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(result).toHaveLength(1);
    });

    it('hides a non-approved hotel from a customer', async () => {
      mockHotels(
        makeHotel({
          id: 'hotel-1',
          partner_id: 'partner-1',
          status: HotelStatus.DRAFT,
        }),
      );

      await expect(
        service.findAll('hotel-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      HotelStatus.DRAFT,
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.APPROVED,
      HotelStatus.REJECTED,
      HotelStatus.SUSPENDED,
    ])(
      'lets a partner list images of their own %s hotel',
      async (status) => {
        const partner = makePartner();
        const hotel = makeHotel({
          id: 'hotel-1',
          partner_id: partner.id,
          status,
        });
        partnerRepo.findOne.mockResolvedValueOnce(partner);
        mockHotels(hotel);
        imageRepo.find.mockResolvedValueOnce([makeImage()]);

        const result = await service.findAll('hotel-1', requester);

        expect(imageRepo.find).toHaveBeenCalledWith({
          where: { hotel_id: 'hotel-1' },
          order: { display_order: 'ASC' },
        });
        expect(result).toHaveLength(1);
      },
    );

    it("does not let a partner list a private hotel owned by another partner", async () => {
      partnerRepo.findOne.mockResolvedValueOnce(makePartner());
      mockHotels(
        makeHotel({
          id: otherPartnerHotelId,
          partner_id: 'partner-2',
          status: HotelStatus.DRAFT,
        }),
      );

      await expect(
        service.findAll(otherPartnerHotelId, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.find).not.toHaveBeenCalled();
    });

    it("falls back to the public view for another partner's approved hotel", async () => {
      partnerRepo.findOne.mockResolvedValueOnce(makePartner());
      mockHotels(
        makeHotel({
          id: otherPartnerHotelId,
          partner_id: 'partner-2',
          status: HotelStatus.APPROVED,
        }),
      );
      imageRepo.find.mockResolvedValueOnce([makeImage()]);

      await expect(
        service.findAll(otherPartnerHotelId, requester),
      ).resolves.toHaveLength(1);
    });

    it.each([
      HotelStatus.DRAFT,
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.APPROVED,
      HotelStatus.REJECTED,
      HotelStatus.SUSPENDED,
    ])('lets an admin list images of a %s hotel', async (status) => {
      mockHotels(
        makeHotel({
          id: 'hotel-1',
          partner_id: 'partner-1',
          status,
        }),
      );
      imageRepo.find.mockResolvedValueOnce([makeImage()]);

      const result = await service.findAll('hotel-1', admin);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1' },
        select: { id: true },
      });
      expect(result).toHaveLength(1);
    });

    it('does not request soft-deleted images', async () => {
      mockHotels(approvedHotel());
      imageRepo.find.mockResolvedValueOnce([makeImage()]);

      await service.findAll('hotel-1');

      // The repository applies TypeORM's delete-date filter by default.
      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { hotel_id: 'hotel-1' },
        order: { display_order: 'ASC' },
      });
      expect(imageRepo.find.mock.calls[0]?.[0]).not.toHaveProperty(
        'withDeleted',
      );
    });
  });

  describe('create', () => {
    const dto: CreateHotelImageDto = {
      image_url: 'https://example.com/hotel-image.jpg',
      is_thumbnail: false,
      display_order: 2,
    };

    it('adds an image to a hotel owned by the authenticated partner', async () => {
      const result = await service.create('hotel-1', dto, requester);

      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', partner_id: 'partner-1' },
        select: { id: true },
      });
      expect(imageTxRepo.create).toHaveBeenCalledWith({
        hotel_id: 'hotel-1',
        image_url: 'https://example.com/hotel-image.jpg',
        is_thumbnail: false,
        display_order: 2,
      });
      expect(imageTxRepo.update).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: 'image-1',
        image_url: 'https://example.com/hotel-image.jpg',
        is_thumbnail: false,
        display_order: 2,
      });
    });

    it('unsets the previous thumbnail before saving a new thumbnail', async () => {
      await service.create(
        'hotel-1',
        {
          image_url: dto.image_url,
          is_thumbnail: true,
          display_order: 0,
        },
        requester,
      );

      expect(imageTxRepo.update).toHaveBeenCalledWith(
        { hotel_id: 'hotel-1', is_thumbnail: true },
        { is_thumbnail: false },
      );
      expect(imageTxRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ is_thumbnail: true }),
      );
    });

    it('allows an admin to add an image to any hotel', async () => {
      await service.create('hotel-1', dto, admin);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1' },
        select: { id: true },
      });
    });

    it("does not let a partner add images to another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-2', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects a customer even if the service is reached directly', async () => {
      await expect(
        service.create('hotel-1', dto, {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(hotelRepo.findOne).not.toHaveBeenCalled();
    });

    it('translates a concurrent thumbnail unique violation into a conflict', async () => {
      const driverError = Object.assign(new Error('duplicate key'), {
        code: '23505',
      });
      imageRepo.manager.transaction.mockRejectedValueOnce(
        new QueryFailedError('INSERT', [], driverError),
      );

      await expect(
        service.create(
          'hotel-1',
          {
            image_url: dto.image_url,
            is_thumbnail: true,
            display_order: dto.display_order,
          },
          requester,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('update', () => {
    it('updates the URL and display order without changing ownership fields', async () => {
      const image = makeImage();
      imageTxRepo.findOne.mockResolvedValueOnce(image);
      const dto: UpdateHotelImageDto = {
        image_url: 'https://example.com/updated.jpg',
        display_order: 5,
      };

      const result = await service.update('hotel-1', 'image-1', dto, requester);

      expect(imageTxRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'image-1', hotel_id: 'hotel-1' },
      });
      expect(imageRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'image-1',
          hotel_id: 'hotel-1',
          image_url: 'https://example.com/updated.jpg',
          display_order: 5,
        }),
      );
      expect(result.display_order).toBe(5);
    });

    it('rejects an image that does not belong to the hotel', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('hotel-1', 'image-2', { display_order: 1 }, requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects updates from another partner', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('hotel-2', 'image-1', { display_order: 1 }, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageTxRepo.findOne).not.toHaveBeenCalled();
    });

    it('rejects updates from a customer', async () => {
      await expect(
        service.update(
          'hotel-1',
          'image-1',
          { display_order: 1 },
          { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(imageTxRepo.findOne).not.toHaveBeenCalled();
    });

    it('allows an admin to update an image of any hotel', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(makeImage());

      const result = await service.update(
        'hotel-1',
        'image-1',
        { display_order: 7 },
        admin,
      );

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(result.display_order).toBe(7);
    });
  });

  describe('setThumbnail', () => {
    it('unsets the previous thumbnail and sets the selected image', async () => {
      const image = makeImage({ is_thumbnail: false, display_order: 3 });
      imageTxRepo.findOne.mockResolvedValueOnce(image);

      const result = await service.setThumbnail(
        'hotel-1',
        'image-1',
        requester,
      );

      expect(imageTxRepo.update).toHaveBeenCalledWith(
        { hotel_id: 'hotel-1', is_thumbnail: true },
        { is_thumbnail: false },
      );
      expect(imageTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'image-1', is_thumbnail: true }),
      );
      expect(result.is_thumbnail).toBe(true);
    });

    it('rejects setting an image from another hotel as the thumbnail', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.setThumbnail('hotel-1', 'image-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageTxRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes a normal image without promoting another thumbnail', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(
        makeImage({ is_thumbnail: false }),
      );

      const result = await service.remove('hotel-1', 'image-1', requester);

      expect(imageTxRepo.softDelete).toHaveBeenCalledWith('image-1');
      expect(imageTxRepo.findOne).toHaveBeenCalledTimes(1);
      expect(imageTxRepo.save).not.toHaveBeenCalled();
      expect(result).toBeNull();
    });

    it('promotes the image with the smallest display_order after deleting the thumbnail', async () => {
      const thumbnail = makeImage({ is_thumbnail: true, display_order: 0 });
      const next = makeImage({
        id: 'image-2',
        is_thumbnail: false,
        display_order: 1,
      });
      imageTxRepo.findOne
        .mockResolvedValueOnce(thumbnail)
        .mockResolvedValueOnce(next);

      await service.remove('hotel-1', 'image-1', requester);

      expect(imageTxRepo.save).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ id: 'image-1', is_thumbnail: false }),
      );
      expect(imageTxRepo.softDelete).toHaveBeenCalledWith('image-1');
      expect(imageTxRepo.findOne).toHaveBeenLastCalledWith({
        where: { hotel_id: 'hotel-1' },
        order: { display_order: 'ASC' },
      });
      expect(imageTxRepo.save).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ id: 'image-2', is_thumbnail: true }),
      );
    });

    it('leaves the hotel without a thumbnail when no image remains', async () => {
      imageTxRepo.findOne
        .mockResolvedValueOnce(makeImage({ is_thumbnail: true }))
        .mockResolvedValueOnce(null);

      await service.remove('hotel-1', 'image-1', requester);

      expect(imageTxRepo.softDelete).toHaveBeenCalledWith('image-1');
      expect(imageTxRepo.save).toHaveBeenCalledTimes(1);
    });

    it('rejects deleting an image that does not belong to the hotel', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('hotel-1', 'image-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageTxRepo.softDelete).not.toHaveBeenCalled();
    });

    it('rejects deletion by a customer', async () => {
      await expect(
        service.remove('hotel-1', 'image-1', {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("rejects deletion for another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('hotel-2', 'image-1', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageTxRepo.softDelete).not.toHaveBeenCalled();
    });

    it('allows an admin to delete an image of any hotel', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(
        makeImage({ is_thumbnail: false }),
      );

      await service.remove('hotel-1', 'image-1', admin);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
      expect(imageTxRepo.softDelete).toHaveBeenCalledWith('image-1');
    });
  });
});
