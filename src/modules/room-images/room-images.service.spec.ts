import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { In } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import type { CreateRoomImageDto } from './dto/create-room-image.dto.js';
import type { ReorderRoomImagesDto } from './dto/reorder-room-images.dto.js';
import { RoomImageEntity } from './entities/room-image.entity.js';
import { RoomImagesService } from './room-images.service.js';

const makeImage = (overrides: Partial<RoomImageEntity> = {}): RoomImageEntity =>
  ({
    id: 'image-1',
    room_type_id: 'room-1',
    image_url: 'https://example.com/image-1.jpg',
    display_order: 0,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as RoomImageEntity;

const makeRoom = (overrides: Partial<RoomEntity> = {}): RoomEntity =>
  ({
    id: 'room-1',
    hotel_id: 'hotel-1',
    ...overrides,
  }) as RoomEntity;

const makeHotel = (overrides: Partial<HotelEntity> = {}): HotelEntity =>
  ({
    id: 'hotel-1',
    partner_id: 'partner-1',
    status: HotelStatus.DRAFT,
    ...overrides,
  }) as HotelEntity;

const makePartner = (overrides: Partial<PartnerEntity> = {}): PartnerEntity =>
  ({
    id: 'partner-1',
    user_id: 'user-1',
    ...overrides,
  }) as PartnerEntity;

describe('RoomImagesService', () => {
  let service: RoomImagesService;

  const requester = {
    sub: 'user-1',
    roles: [RoleEnum.PARTNER],
  };

  const imageTxRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    save: vi.fn(),
  };

  const imageRepo = {
    create: vi.fn(),
    save: vi.fn(),
    softDelete: vi.fn(),
    find: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(() => imageTxRepo),
    },
  };

  const roomRepo = {
    findOne: vi.fn(),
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

  beforeEach(async () => {
    vi.resetAllMocks();

    imageRepo.manager.transaction.mockImplementation(
      async (callback: (entityManager: unknown) => Promise<unknown>) =>
        callback(manager),
    );
    imageRepo.manager.getRepository.mockReturnValue(imageTxRepo);
    manager.getRepository.mockReturnValue(imageTxRepo);

    imageRepo.create.mockImplementation((data: Partial<RoomImageEntity>) =>
      makeImage(data),
    );
    imageRepo.save.mockImplementation(async (image: RoomImageEntity) => image);
    imageRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });
    imageRepo.find.mockResolvedValue([]);

    imageTxRepo.findOne.mockResolvedValue(makeImage());
    imageTxRepo.find.mockResolvedValue([]);
    imageTxRepo.save.mockImplementation(async (images: unknown) => images);

    roomRepo.findOne.mockResolvedValue(makeRoom());
    hotelRepo.findOne.mockResolvedValue(makeHotel());
    partnerRepo.findOne.mockResolvedValue(makePartner());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomImagesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(RoomImageEntity),
          useValue: imageRepo,
        },
        { provide: getRepositoryToken(RoomEntity), useValue: roomRepo },
        { provide: getRepositoryToken(HotelEntity), useValue: hotelRepo },
        { provide: getRepositoryToken(PartnerEntity), useValue: partnerRepo },
      ],
    }).compile();

    service = module.get<RoomImagesService>(RoomImagesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('lists images of the owned room type ordered by display_order', async () => {
      const first = makeImage({ display_order: 0 });
      const second = makeImage({
        id: 'image-2',
        image_url: 'https://example.com/image-2.jpg',
        display_order: 1,
      });
      imageRepo.find.mockResolvedValueOnce([first, second]);

      const result = await service.findAll('hotel-1', 'room-1', requester);

      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', partner_id: 'partner-1' },
        select: { id: true, status: true },
      });
      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1' },
      });
      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { room_type_id: 'room-1' },
        order: { display_order: 'ASC', created_at: 'ASC' },
      });
      expect(result).toEqual([
        {
          id: 'image-1',
          image_url: 'https://example.com/image-1.jpg',
          display_order: 0,
        },
        {
          id: 'image-2',
          image_url: 'https://example.com/image-2.jpg',
          display_order: 1,
        },
      ]);
    });

    it("rejects listing another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findAll('hotel-2', 'room-1', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.findOne).not.toHaveBeenCalled();
    });

    it('rejects a room type that does not belong to the hotel', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findAll('hotel-1', 'room-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('returns an image that belongs to the room type', async () => {
      const result = await service.findOne(
        'hotel-1',
        'room-1',
        'image-1',
        requester,
      );

      expect(imageTxRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'image-1', room_type_id: 'room-1' },
      });
      expect(result).toEqual({
        id: 'image-1',
        image_url: 'https://example.com/image-1.jpg',
        display_order: 0,
      });
    });

    it('rejects an image belonging to another room type', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findOne('hotel-1', 'room-1', 'image-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('create', () => {
    const dto: CreateRoomImageDto = {
      image_url: 'https://example.com/room-image.jpg',
      display_order: 2,
    };

    it('adds an image using the room type from the route', async () => {
      const result = await service.create('hotel-1', 'room-1', dto, requester);

      expect(imageRepo.create).toHaveBeenCalledWith({
        room_type_id: 'room-1',
        image_url: 'https://example.com/room-image.jpg',
        display_order: 2,
      });
      expect(result).toEqual({
        id: 'image-1',
        image_url: 'https://example.com/room-image.jpg',
        display_order: 2,
      });
    });

    it('ignores a room_type_id supplied in the body', async () => {
      const body = Object.assign({}, dto, {
        room_type_id: 'room-9',
      }) as CreateRoomImageDto;

      await service.create('hotel-1', 'room-1', body, requester);

      expect(imageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ room_type_id: 'room-1' }),
      );
    });

    it('defaults display_order to 0 when omitted', async () => {
      await service.create(
        'hotel-1',
        'room-1',
        { image_url: 'https://example.com/room-image.jpg' },
        requester,
      );

      expect(imageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ display_order: 0 }),
      );
    });

    it.each([
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.SUSPENDED,
    ])('rejects creation while the hotel is %s', async (status) => {
      hotelRepo.findOne.mockResolvedValueOnce(makeHotel({ status }));

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageRepo.create).not.toHaveBeenCalled();
    });

    it('allows creation while the hotel is REJECTED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.REJECTED }),
      );

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).resolves.toBeDefined();
    });

    it('allows adding room images while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      const result = await service.create('hotel-1', 'room-1', dto, requester);

      expect(imageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ room_type_id: 'room-1' }),
      );
      expect(result.image_url).toBe('https://example.com/room-image.jpg');
    });

    it("does not let a partner add images to another partner's room type", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-2', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a nonexistent room type', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-1', 'room-9', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a customer even if the service is reached directly', async () => {
      await expect(
        service.create('hotel-1', 'room-1', dto, {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates the URL and display order without changing ownership', async () => {
      const image = makeImage();
      imageTxRepo.findOne.mockResolvedValueOnce(image);

      const result = await service.update(
        'hotel-1',
        'room-1',
        'image-1',
        {
          image_url: 'https://example.com/updated.jpg',
          display_order: 5,
        },
        requester,
      );

      expect(imageRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'image-1',
          room_type_id: 'room-1',
          image_url: 'https://example.com/updated.jpg',
          display_order: 5,
        }),
      );
      expect(result.display_order).toBe(5);
    });

    it('rejects an image belonging to another room type', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'image-9',
          { display_order: 1 },
          requester,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.save).not.toHaveBeenCalled();
    });

    it('allows updating images while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      imageTxRepo.findOne.mockResolvedValueOnce(makeImage());

      const result = await service.update(
        'hotel-1',
        'room-1',
        'image-1',
        { display_order: 1 },
        requester,
      );

      expect(result.display_order).toBe(1);
    });

    it('rejects updates while the hotel is not editable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.SUSPENDED }),
      );

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'image-1',
          { display_order: 1 },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageTxRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft deletes only the selected image', async () => {
      const result = await service.remove(
        'hotel-1',
        'room-1',
        'image-1',
        requester,
      );

      expect(imageRepo.softDelete).toHaveBeenCalledWith('image-1');
      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1' },
      });
      expect(result).toBeNull();
    });

    it('rejects deleting an image of another room type', async () => {
      imageTxRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('hotel-1', 'room-1', 'image-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageRepo.softDelete).not.toHaveBeenCalled();
    });

    it('allows deleting images while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      await service.remove('hotel-1', 'room-1', 'image-1', requester);

      expect(imageRepo.softDelete).toHaveBeenCalledWith('image-1');
    });

    it('rejects deletion while the hotel is not editable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.PENDING_APPROVAL }),
      );

      await expect(
        service.remove('hotel-1', 'room-1', 'image-1', requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageRepo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('reorder', () => {
    const dto: ReorderRoomImagesDto = {
      items: [
        { id: 'image-1', display_order: 2 },
        { id: 'image-2', display_order: 1 },
      ],
    };

    it('updates every supplied image in a single transaction', async () => {
      const first = makeImage({ id: 'image-1', display_order: 0 });
      const second = makeImage({
        id: 'image-2',
        image_url: 'https://example.com/image-2.jpg',
        display_order: 1,
      });
      imageTxRepo.find
        .mockResolvedValueOnce([first, second])
        .mockResolvedValueOnce([second, first]);

      const result = await service.reorder('hotel-1', 'room-1', dto, requester);

      expect(imageRepo.manager.transaction).toHaveBeenCalledTimes(1);
      expect(imageTxRepo.find).toHaveBeenNthCalledWith(1, {
        where: { id: In(['image-1', 'image-2']), room_type_id: 'room-1' },
      });
      expect(imageTxRepo.save).toHaveBeenCalledWith([first, second]);
      expect(first.display_order).toBe(2);
      expect(second.display_order).toBe(1);
      expect(result).toHaveLength(2);
    });

    it('rejects duplicate ids before opening a transaction', async () => {
      const duplicate = {
        items: [
          { id: 'image-1', display_order: 0 },
          { id: 'image-1', display_order: 1 },
        ],
      } as ReorderRoomImagesDto;

      await expect(
        service.reorder('hotel-1', 'room-1', duplicate, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects an id belonging to another room type without saving', async () => {
      imageTxRepo.find.mockResolvedValueOnce([makeImage()]);

      await expect(
        service.reorder('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(imageTxRepo.save).not.toHaveBeenCalled();
    });

    it('rejects reordering while the hotel is not editable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.SUSPENDED }),
      );

      await expect(
        service.reorder('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(imageRepo.manager.transaction).not.toHaveBeenCalled();
    });
  });
});
