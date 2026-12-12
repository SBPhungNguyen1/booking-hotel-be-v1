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
import { RoomImageEntity } from '../room-images/entities/room-image.entity.js';
import { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';
import type { CreateRoomDto } from './dto/create-room.dto.js';
import type { QueryPublicRoomDto } from './dto/query-public-room.dto.js';
import type { QueryRoomDto } from './dto/query-room.dto.js';
import type { UpdateRoomDto } from './dto/update-room.dto.js';
import { RoomEntity } from './entities/room.entity.js';
import { RoomsService } from './rooms.service.js';

type QueryBuilderMock = {
  where: ReturnType<typeof vi.fn>;
  andWhere: ReturnType<typeof vi.fn>;
  orderBy: ReturnType<typeof vi.fn>;
  skip: ReturnType<typeof vi.fn>;
  take: ReturnType<typeof vi.fn>;
  getMany: ReturnType<typeof vi.fn>;
  getManyAndCount: ReturnType<typeof vi.fn>;
  getExists: ReturnType<typeof vi.fn>;
};

function makeQueryBuilder(): QueryBuilderMock {
  const qb = {
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
    getExists: vi.fn(),
  } as QueryBuilderMock;

  for (const method of Object.values(qb)) {
    method.mockReturnValue(qb);
  }

  return qb;
}

const makeRoom = (overrides: Partial<RoomEntity> = {}): RoomEntity =>
  ({
    id: 'room-1',
    hotel_id: 'hotel-1',
    name: 'Deluxe Double Room',
    description: 'A spacious room with one double bed.',
    max_adults: 2,
    max_children: 1,
    bed_type: 'Double Bed',
    room_size: 32.5,
    total_rooms: 10,
    base_price: 1500000,
    currency: 'VND',
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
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

const validCreateDto = (): CreateRoomDto => ({
  name: 'Deluxe Double Room',
  description: 'A spacious room with one double bed.',
  max_adults: 2,
  max_children: 1,
  bed_type: 'Double Bed',
  room_size: 32.5,
  total_rooms: 10,
  base_price: 1500000,
  currency: 'VND',
});

describe('RoomsService', () => {
  let service: RoomsService;
  let partner: PartnerEntity;
  let room: RoomEntity;

  const requester = {
    sub: 'user-1',
    roles: [RoleEnum.PARTNER],
  };

  const roomQueryBuilder = makeQueryBuilder();
  const inventoryQueryBuilder = makeQueryBuilder();

  const roomRepo = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => roomQueryBuilder),
  };

  const hotelRepo = {
    findOne: vi.fn(),
  };

  const partnerRepo = {
    findOne: vi.fn(),
  };

  const imageRepo = {
    find: vi.fn(),
  };

  const inventoryRepo = {
    createQueryBuilder: vi.fn(() => inventoryQueryBuilder),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    partner = makePartner();
    room = makeRoom();

    for (const method of Object.values(roomQueryBuilder)) {
      method.mockReturnValue(roomQueryBuilder);
    }

    for (const method of Object.values(inventoryQueryBuilder)) {
      method.mockReturnValue(inventoryQueryBuilder);
    }

    inventoryQueryBuilder.getExists.mockResolvedValue(false);

    roomRepo.create.mockImplementation((data: Partial<RoomEntity>) =>
      makeRoom(data),
    );
    roomRepo.save.mockImplementation(async (item: RoomEntity) => item);
    roomRepo.findOne.mockResolvedValue(room);
    roomRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    hotelRepo.findOne.mockResolvedValue(makeHotel());
    partnerRepo.findOne.mockResolvedValue(partner);
    imageRepo.find.mockResolvedValue([]);

    roomQueryBuilder.getMany.mockResolvedValue([room]);
    roomQueryBuilder.getManyAndCount.mockResolvedValue([[room], 1]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        { provide: getRepositoryToken(RoomEntity), useValue: roomRepo },
        { provide: getRepositoryToken(HotelEntity), useValue: hotelRepo },
        { provide: getRepositoryToken(PartnerEntity), useValue: partnerRepo },
        {
          provide: getRepositoryToken(RoomImageEntity),
          useValue: imageRepo,
        },
        {
          provide: getRepositoryToken(RoomInventoryEntity),
          useValue: inventoryRepo,
        },
      ],
    }).compile();

    service = module.get<RoomsService>(RoomsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates a room type under the owned hotel', async () => {
      const result = await service.create(
        'hotel-1',
        validCreateDto(),
        requester,
      );

      expect(partnerRepo.findOne).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
      });
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', partner_id: 'partner-1' },
        select: { id: true, status: true },
      });
      expect(roomRepo.create).toHaveBeenCalledWith({
        hotel_id: 'hotel-1',
        name: 'Deluxe Double Room',
        description: 'A spacious room with one double bed.',
        max_adults: 2,
        max_children: 1,
        bed_type: 'Double Bed',
        room_size: 32.5,
        total_rooms: 10,
        base_price: 1500000,
        currency: 'VND',
      });
      expect(result.hotel_id).toBe('hotel-1');
    });

    it('takes hotel_id from the route and ignores client-supplied internal fields', async () => {
      const dto = Object.assign(validCreateDto(), {
        hotel_id: 'hotel-2',
        is_active: false,
        id: 'attacker-id',
      }) as CreateRoomDto;

      await service.create('hotel-1', dto, requester);

      expect(roomRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ hotel_id: 'hotel-1' }),
      );
      expect(roomRepo.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ is_active: false }),
      );
      expect(roomRepo.create).not.toHaveBeenCalledWith(
        expect.objectContaining({ id: 'attacker-id' }),
      );
    });

    it('defaults max_children to 0 and currency to VND', async () => {
      const dto = validCreateDto();
      delete dto.max_children;
      delete dto.currency;

      await service.create('hotel-1', dto, requester);

      expect(roomRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ max_children: 0, currency: 'VND' }),
      );
    });

    it("rejects creating a room type in another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-2', validCreateDto(), requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a nonexistent or soft-deleted hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-1', validCreateDto(), requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.SUSPENDED,
    ])('rejects creation while the hotel is %s', async (status) => {
      hotelRepo.findOne.mockResolvedValueOnce(makeHotel({ status }));

      await expect(
        service.create('hotel-1', validCreateDto(), requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(roomRepo.create).not.toHaveBeenCalled();
    });

    it('allows creation while the hotel is REJECTED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.REJECTED }),
      );

      await expect(
        service.create('hotel-1', validCreateDto(), requester),
      ).resolves.toBeDefined();
    });

    it('allows creation while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      const result = await service.create(
        'hotel-1',
        validCreateDto(),
        requester,
      );

      expect(result.hotel_id).toBe('hotel-1');
      expect(roomRepo.save).toHaveBeenCalled();
    });

    it('rejects a user without a partner profile', async () => {
      partnerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-1', validCreateDto(), requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(hotelRepo.findOne).not.toHaveBeenCalled();
    });

    it('rejects a customer even if the service is reached directly', async () => {
      await expect(
        service.create('hotel-1', validCreateDto(), {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(partnerRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('findAllForHotel', () => {
    it('loads images for every returned room type in a single query', async () => {
      const secondRoom = makeRoom({ id: 'room-2' });
      roomQueryBuilder.getManyAndCount.mockResolvedValueOnce([
        [room, secondRoom],
        2,
      ]);

      await service.findAllForHotel(
        'hotel-1',
        { page: 1, limit: 10 } as QueryRoomDto,
        requester,
      );

      expect(imageRepo.find).toHaveBeenCalledTimes(1);
      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { room_type_id: In(['room-1', 'room-2']) },
        order: { display_order: 'ASC', created_at: 'ASC' },
      });
      expect(room.images).toEqual([]);
      expect(secondRoom.images).toEqual([]);
    });

    it('lists only the room types of the requested hotel', async () => {
      const result = await service.findAllForHotel(
        'hotel-1',
        { page: 1, limit: 10 } as QueryRoomDto,
        requester,
      );

      expect(roomQueryBuilder.where).toHaveBeenCalledWith(
        'room.hotel_id = :hotel_id',
        { hotel_id: 'hotel-1' },
      );
      expect(roomQueryBuilder.orderBy).toHaveBeenCalledWith(
        'room.created_at',
        'DESC',
      );
      expect(roomQueryBuilder.skip).toHaveBeenCalledWith(0);
      expect(roomQueryBuilder.take).toHaveBeenCalledWith(10);
      expect(result.items).toEqual([room]);
      expect(result.meta).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        total_pages: 1,
      });
    });

    it('filters by keyword and active status', async () => {
      await service.findAllForHotel(
        'hotel-1',
        {
          page: 1,
          limit: 10,
          keyword: 'deluxe',
          is_active: false,
        } as QueryRoomDto,
        requester,
      );

      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.name ILIKE :keyword',
        { keyword: '%deluxe%' },
      );
      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.is_active = :is_active',
        { is_active: false },
      );
    });

    it('returns every room type without pagination when limit is -1', async () => {
      const result = await service.findAllForHotel(
        'hotel-1',
        { page: 1, limit: -1 } as QueryRoomDto,
        requester,
      );

      expect(roomQueryBuilder.skip).not.toHaveBeenCalled();
      expect(result.meta).toEqual({
        page: 1,
        limit: -1,
        total: 1,
        total_pages: 1,
      });
    });

    it("rejects listing another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findAllForHotel(
          'hotel-2',
          { page: 1, limit: 10 } as QueryRoomDto,
          requester,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('rejects an unsupported sort field', async () => {
      await expect(
        service.findAllForHotel(
          'hotel-1',
          {
            page: 1,
            limit: 10,
            sort_by: 'description',
          } as unknown as QueryRoomDto,
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findOneForHotel', () => {
    it('returns a room type that belongs to the hotel', async () => {
      const result = await service.findOneForHotel(
        'hotel-1',
        'room-1',
        requester,
      );

      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1' },
      });
      expect(result).toBe(room);
    });

    it('rejects a room type id that belongs to another hotel', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findOneForHotel('hotel-1', 'room-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects access through another partner hotel before loading rooms', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findOneForHotel('hotel-2', 'room-1', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.findOne).not.toHaveBeenCalled();
    });

    it('includes images ordered by display_order', async () => {
      imageRepo.find.mockResolvedValueOnce([
        {
          id: 'image-1',
          room_type_id: 'room-1',
          image_url: 'https://example.com/image-1.jpg',
          display_order: 0,
        },
        {
          id: 'image-2',
          room_type_id: 'room-1',
          image_url: 'https://example.com/image-2.jpg',
          display_order: 1,
        },
      ]);

      const result = await service.findOneForHotel(
        'hotel-1',
        'room-1',
        requester,
      );

      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { room_type_id: In(['room-1']) },
        order: { display_order: 'ASC', created_at: 'ASC' },
      });
      expect(result.images).toEqual([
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
  });

  describe('update', () => {
    it('updates only supplied fields of a DRAFT hotel room', async () => {
      const dto: UpdateRoomDto = { name: 'Family Room', total_rooms: 4 };

      const result = await service.update('hotel-1', 'room-1', dto, requester);

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'room-1',
          hotel_id: 'hotel-1',
          name: 'Family Room',
          total_rooms: 4,
          max_adults: 2,
          base_price: 1500000,
        }),
      );
      expect(result.name).toBe('Family Room');
    });

    it('clears nullable fields when null is supplied', async () => {
      await service.update(
        'hotel-1',
        'room-1',
        { description: null, bed_type: null, room_size: null },
        requester,
      );

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          description: null,
          bed_type: null,
          room_size: null,
        }),
      );
    });

    it('does not allow changing hotel_id from the body', async () => {
      const dto = Object.assign(
        { name: 'Family Room' },
        {
          hotel_id: 'hotel-2',
          is_active: false,
        },
      ) as UpdateRoomDto;

      await service.update('hotel-1', 'room-1', dto, requester);

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ hotel_id: 'hotel-1' }),
      );
      expect(roomRepo.save).not.toHaveBeenCalledWith(
        expect.objectContaining({ is_active: false }),
      );
    });

    it('allows updating a room type of an APPROVED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      const result = await service.update(
        'hotel-1',
        'room-1',
        { name: 'Renovated Room' },
        requester,
      );

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Renovated Room' }),
      );
      expect(result.name).toBe('Renovated Room');
    });

    it('rejects updating a room type of a SUSPENDED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.SUSPENDED }),
      );

      await expect(
        service.update('hotel-1', 'room-1', { name: 'New' }, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(roomRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a room type that does not belong to the hotel', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('hotel-1', 'room-9', { name: 'New' }, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.save).not.toHaveBeenCalled();
    });

    it('rejects reducing total_rooms when future inventory exceeds the new capacity', async () => {
      inventoryQueryBuilder.getExists.mockResolvedValueOnce(true);

      await expect(
        service.update('hotel-1', 'room-1', { total_rooms: 4 }, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.createQueryBuilder).toHaveBeenCalledWith(
        'inventory',
      );
      expect(inventoryQueryBuilder.andWhere).toHaveBeenCalledWith(
        'inventory.date >= CURRENT_DATE',
      );
      expect(inventoryQueryBuilder.andWhere).toHaveBeenCalledWith(
        '(inventory.total_rooms > :next_total OR inventory.reserved_rooms > :next_total)',
        { next_total: 4 },
      );
      expect(roomRepo.save).not.toHaveBeenCalled();
    });

    it('allows reducing total_rooms when future inventory still fits', async () => {
      inventoryQueryBuilder.getExists.mockResolvedValueOnce(false);

      await service.update('hotel-1', 'room-1', { total_rooms: 4 }, requester);

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ total_rooms: 4 }),
      );
    });

    it('does not inspect inventory when total_rooms is not reduced', async () => {
      await service.update('hotel-1', 'room-1', { total_rooms: 12 }, requester);

      expect(inventoryRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ total_rooms: 12 }),
      );
    });
  });

  describe('remove', () => {
    it('soft deletes the room type without deleting the hotel', async () => {
      const result = await service.remove('hotel-1', 'room-1', requester);

      expect(roomRepo.softDelete).toHaveBeenCalledWith('room-1');
      expect(hotelRepo.findOne).toHaveBeenCalled();
      expect(result).toBeNull();
    });

    it('rejects deleting a room type of a non-editable hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.PENDING_APPROVAL }),
      );

      await expect(
        service.remove('hotel-1', 'room-1', requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });

    it('rejects deleting a room type id from another hotel', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('hotel-1', 'room-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('activate and deactivate', () => {
    it('activates a room type and changes only is_active', async () => {
      roomRepo.findOne.mockResolvedValueOnce(makeRoom({ is_active: false }));

      const result = await service.activate('hotel-1', 'room-1', requester);

      expect(roomRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'room-1',
          is_active: true,
          name: 'Deluxe Double Room',
        }),
      );
      expect(result.is_active).toBe(true);
    });

    it('deactivates a room type without deleting it', async () => {
      const result = await service.deactivate('hotel-1', 'room-1', requester);

      expect(result.is_active).toBe(false);
      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });

    it('is idempotent when the room type is already active', async () => {
      const first = await service.activate('hotel-1', 'room-1', requester);
      const second = await service.activate('hotel-1', 'room-1', requester);

      expect(first.is_active).toBe(true);
      expect(second.is_active).toBe(true);
      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });

    it('activates a room type of an APPROVED hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      roomRepo.findOne.mockResolvedValueOnce(makeRoom({ is_active: false }));

      const result = await service.activate('hotel-1', 'room-1', requester);

      expect(result.is_active).toBe(true);
      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });

    it('deactivates a room type of an APPROVED hotel without deleting it', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      const result = await service.deactivate('hotel-1', 'room-1', requester);

      expect(result.is_active).toBe(false);
      expect(roomRepo.softDelete).not.toHaveBeenCalled();
    });

    it('rejects activation while the hotel is not editable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.SUSPENDED }),
      );

      await expect(
        service.activate('hotel-1', 'room-1', requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(roomRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('public discovery', () => {
    it('lists active room types of an approved hotel', async () => {
      const result = await service.findPublicAll('hotel-1', {
        page: 1,
        limit: 10,
      } as QueryPublicRoomDto);

      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', status: HotelStatus.APPROVED },
        select: { id: true },
      });
      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.is_active = :is_active',
        { is_active: true },
      );
      expect(result.items).toEqual([room]);
    });

    it('filters by capacity and bed type', async () => {
      await service.findPublicAll('hotel-1', {
        page: 1,
        limit: 10,
        max_adults: 2,
        max_children: 1,
        bed_type: 'Double Bed',
      } as QueryPublicRoomDto);

      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.max_adults = :max_adults',
        { max_adults: 2 },
      );
      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.max_children = :max_children',
        { max_children: 1 },
      );
      expect(roomQueryBuilder.andWhere).toHaveBeenCalledWith(
        'room.bed_type ILIKE :bed_type',
        { bed_type: 'Double Bed' },
      );
    });

    it('sorts by a whitelisted public field', async () => {
      await service.findPublicAll('hotel-1', {
        page: 1,
        limit: 10,
        sort_by: 'base_price',
      } as QueryPublicRoomDto);

      expect(roomQueryBuilder.orderBy).toHaveBeenCalledWith(
        'room.base_price',
        'DESC',
      );
    });

    it('rejects a sort field outside the public whitelist', async () => {
      await expect(
        service.findPublicAll('hotel-1', {
          page: 1,
          limit: 10,
          sort_by: 'total_rooms',
        } as unknown as QueryPublicRoomDto),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('does not expose room types of an unapproved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicAll('hotel-1', {
          page: 1,
          limit: 10,
        } as QueryPublicRoomDto),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns an active room type of an approved hotel', async () => {
      const result = await service.findPublicOne('hotel-1', 'room-1');

      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1', is_active: true },
      });
      expect(result).toBe(room);
    });

    it('hides an inactive room type', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicOne('hotel-1', 'room-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('hides a room type requested through a different hotel id', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicOne('hotel-2', 'room-1'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-2', is_active: true },
      });
    });

    it('hides room types of an unapproved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicOne('hotel-1', 'room-1'),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.findOne).not.toHaveBeenCalled();
    });

    it('includes images of an active room type', async () => {
      imageRepo.find.mockResolvedValueOnce([
        {
          id: 'image-1',
          room_type_id: 'room-1',
          image_url: 'https://example.com/image-1.jpg',
          display_order: 0,
        },
      ]);

      const result = await service.findPublicOne('hotel-1', 'room-1');

      expect(result.images).toEqual([
        {
          id: 'image-1',
          image_url: 'https://example.com/image-1.jpg',
          display_order: 0,
        },
      ]);
    });

    it('loads public list images only for the active room types returned', async () => {
      await service.findPublicAll('hotel-1', {
        page: 1,
        limit: 10,
      } as QueryPublicRoomDto);

      expect(imageRepo.find).toHaveBeenCalledWith({
        where: { room_type_id: In(['room-1']) },
        order: { display_order: 'ASC', created_at: 'ASC' },
      });
    });
  });
});
