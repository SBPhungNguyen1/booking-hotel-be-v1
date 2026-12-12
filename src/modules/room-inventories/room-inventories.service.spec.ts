import {
  BadRequestException,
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
import { RoomEntity } from '../rooms/entities/room.entity.js';
import type { BulkCreateRoomInventoryDto } from './dto/bulk-create-room-inventory.dto.js';
import type { CreateRoomInventoryDto } from './dto/create-room-inventory.dto.js';
import type { QueryPublicAvailabilityDto } from './dto/query-public-availability.dto.js';
import type { QueryRoomInventoriesDto } from './dto/query-room-inventories.dto.js';
import type { UpdateRoomInventoryDto } from './dto/update-room-inventory.dto.js';
import { RoomInventoryEntity } from './entities/room-inventory.entity.js';
import { RoomInventoriesService } from './room-inventories.service.js';
import { MAX_ROOM_INVENTORY_RANGE_DAYS } from './room-inventory.constants.js';

const makeInventory = (
  overrides: Partial<RoomInventoryEntity> = {},
): RoomInventoryEntity =>
  ({
    id: 'inventory-1',
    room_type_id: 'room-1',
    date: '2026-12-10',
    total_rooms: 10,
    reserved_rooms: 0,
    price_per_night: '1500000.00',
    is_closed: false,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as RoomInventoryEntity;

const makeRoom = (overrides: Partial<RoomEntity> = {}): RoomEntity =>
  ({
    id: 'room-1',
    hotel_id: 'hotel-1',
    total_rooms: 10,
    currency: 'VND',
    is_active: true,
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

const uniqueViolation = () =>
  new QueryFailedError('INSERT INTO room_inventories', [], {
    code: '23505',
  } as unknown as Error);

describe('RoomInventoriesService', () => {
  let service: RoomInventoriesService;

  const requester = {
    sub: 'user-1',
    roles: [RoleEnum.PARTNER],
  };

  const txRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    softDelete: vi.fn(),
  };

  const manager = {
    getRepository: vi.fn(() => txRepo),
  };

  const inventoryRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(() => txRepo),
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

  beforeEach(async () => {
    vi.clearAllMocks();

    inventoryRepo.manager.transaction.mockImplementation(
      async (callback: (entityManager: unknown) => Promise<unknown>) =>
        callback(manager),
    );
    manager.getRepository.mockReturnValue(txRepo);

    inventoryRepo.create.mockImplementation((data: Partial<RoomInventoryEntity>) =>
      makeInventory(data),
    );
    inventoryRepo.save.mockImplementation(async (item: RoomInventoryEntity) => item);
    inventoryRepo.findOne.mockResolvedValue(null);
    inventoryRepo.find.mockResolvedValue([]);

    txRepo.create.mockImplementation((data: Partial<RoomInventoryEntity>) =>
      makeInventory(data),
    );
    txRepo.save.mockImplementation(
      async (value: RoomInventoryEntity | RoomInventoryEntity[]) => value,
    );
    txRepo.findOne.mockResolvedValue(null);
    txRepo.find.mockResolvedValue([]);
    txRepo.restore.mockResolvedValue({ affected: 1, raw: [] });
    txRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    roomRepo.findOne.mockResolvedValue(makeRoom());
    hotelRepo.findOne.mockResolvedValue(makeHotel());
    partnerRepo.findOne.mockResolvedValue(makePartner());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomInventoriesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(RoomInventoryEntity),
          useValue: inventoryRepo,
        },
        { provide: getRepositoryToken(RoomEntity), useValue: roomRepo },
        { provide: getRepositoryToken(HotelEntity), useValue: hotelRepo },
        { provide: getRepositoryToken(PartnerEntity), useValue: partnerRepo },
      ],
    }).compile();

    service = module.get<RoomInventoriesService>(RoomInventoriesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const dto: CreateRoomInventoryDto = {
      date: '2026-12-10',
      total_rooms: 10,
      price_per_night: '1500000.00',
    };

    it('creates inventory with the room type from the route and defaults', async () => {
      const result = await service.create('hotel-1', 'room-1', dto, requester);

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
      expect(txRepo.create).toHaveBeenCalledWith({
        room_type_id: 'room-1',
        date: '2026-12-10',
        total_rooms: 10,
        reserved_rooms: 0,
        price_per_night: '1500000.00',
        is_closed: false,
      });
      expect(result).toMatchObject({
        room_type_id: 'room-1',
        date: '2026-12-10',
        available_rooms: 10,
        bookable_rooms: 10,
        currency: 'VND',
      });
    });

    it('ignores a room_type_id supplied in the body', async () => {
      const body = Object.assign({}, dto, {
        room_type_id: 'room-9',
      }) as CreateRoomInventoryDto;

      await service.create('hotel-1', 'room-1', body, requester);

      expect(txRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ room_type_id: 'room-1' }),
      );
    });

    it('restores a soft-deleted record for the same date instead of failing the unique index', async () => {
      txRepo.findOne.mockResolvedValueOnce(
        makeInventory({ deleted_at: new Date('2026-02-01T00:00:00.000Z') }),
      );

      const result = await service.create('hotel-1', 'room-1', dto, requester);

      expect(txRepo.restore).toHaveBeenCalledWith('inventory-1');
      expect(txRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'inventory-1',
          date: '2026-12-10',
          total_rooms: 10,
        }),
      );
      expect(result.room_type_id).toBe('room-1');
    });

    it('rejects an active duplicate for the same room type and date', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory());

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('maps a database unique violation to a conflict', async () => {
      txRepo.save.mockRejectedValueOnce(uniqueViolation());

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it.each([
      '2026-2-10',
      '2026-02-30',
      '2026-13-01',
      '10-12-2026',
      'not-a-date',
    ])('rejects the invalid date %s', async (date) => {
      await expect(
        service.create(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, { date }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects a negative total room quantity', async () => {
      await expect(
        service.create(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, { total_rooms: -1 }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects reserved rooms greater than total rooms', async () => {
      await expect(
        service.create(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, { total_rooms: 5, reserved_rooms: 6 }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects total rooms above the room type capacity', async () => {
      await expect(
        service.create(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, { total_rooms: 11 }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it.each(['-1', '1.234', 'abc', '1e3', '.50', '5.'])(
      'rejects the invalid price %s',
      async (price_per_night) => {
        await expect(
          service.create(
            'hotel-1',
            'room-1',
            Object.assign({}, dto, { price_per_night }),
            requester,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );

    it("rejects creating inventory in another partner's hotel", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-2', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects a room type that does not belong to the hotel', async () => {
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create('hotel-1', 'room-9', dto, requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      HotelStatus.PENDING_APPROVAL,
      HotelStatus.SUSPENDED,
    ])('rejects creation while the hotel is %s', async (status) => {
      hotelRepo.findOne.mockResolvedValueOnce(makeHotel({ status }));

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('allows creation while the hotel is REJECTED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.REJECTED }),
      );

      await expect(
        service.create('hotel-1', 'room-1', dto, requester),
      ).resolves.toBeDefined();
    });

    it('allows creation while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );

      const result = await service.create('hotel-1', 'room-1', dto, requester);

      expect(result).toMatchObject({
        room_type_id: 'room-1',
        date: '2026-12-10',
        reserved_rooms: 0,
      });
      expect(inventoryRepo.manager.transaction).toHaveBeenCalledTimes(1);
    });

    it('rejects any nonzero reserved_rooms even when it fits total_rooms', async () => {
      await expect(
        service.create(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, { reserved_rooms: 2 }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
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

  describe('bulkCreate', () => {
    const dto: BulkCreateRoomInventoryDto = {
      start_date: '2026-12-10',
      end_date: '2026-12-12',
      total_rooms: 10,
      price_per_night: '1500000.00',
    };

    it('creates one record per inclusive calendar date', async () => {
      const result = await service.bulkCreate(
        'hotel-1',
        'room-1',
        dto,
        requester,
      );

      expect(inventoryRepo.manager.transaction).toHaveBeenCalledTimes(1);
      expect(txRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ room_type_id: 'room-1' }),
          withDeleted: true,
        }),
      );
      expect(txRepo.save).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ date: '2026-12-10' }),
          expect.objectContaining({ date: '2026-12-11' }),
          expect.objectContaining({ date: '2026-12-12' }),
        ]),
      );
      expect(result.created_count).toBe(3);
      expect(result.items.map((item) => item.date)).toEqual([
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
      ]);
    });

    it('handles leap-day boundaries without timezone conversion', async () => {
      const result = await service.bulkCreate(
        'hotel-1',
        'room-1',
        Object.assign({}, dto, {
          start_date: '2028-02-28',
          end_date: '2028-03-01',
        }),
        requester,
      );

      expect(result.items.map((item) => item.date)).toEqual([
        '2028-02-28',
        '2028-02-29',
        '2028-03-01',
      ]);
    });

    it('rejects a start date after the end date before any write', async () => {
      await expect(
        service.bulkCreate(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, {
            start_date: '2026-12-20',
            end_date: '2026-12-10',
          }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects a range above the maximum before any write', async () => {
      await expect(
        service.bulkCreate(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, {
            start_date: '2026-01-01',
            end_date: '2027-01-02',
          }),
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(MAX_ROOM_INVENTORY_RANGE_DAYS).toBe(366);
      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('accepts a range exactly at the maximum', async () => {
      await expect(
        service.bulkCreate(
          'hotel-1',
          'room-1',
          Object.assign({}, dto, {
            start_date: '2026-01-01',
            end_date: '2027-01-01',
          }),
          requester,
        ),
      ).resolves.toBeDefined();
    });

    it('rejects the whole request when any date already has active inventory', async () => {
      txRepo.find.mockResolvedValueOnce([
        makeInventory({ date: '2026-12-11' }),
      ]);

      await expect(
        service.bulkCreate('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('rolls back the transaction on a unique violation', async () => {
      txRepo.save.mockRejectedValueOnce(uniqueViolation());

      await expect(
        service.bulkCreate('hotel-1', 'room-1', dto, requester),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(inventoryRepo.manager.transaction).toHaveBeenCalledTimes(1);
    });

    it('restores soft-deleted dates as part of the same transaction', async () => {
      txRepo.find.mockResolvedValueOnce([
        makeInventory({
          id: 'inventory-2',
          date: '2026-12-11',
          deleted_at: new Date('2026-02-01T00:00:00.000Z'),
        }),
      ]);

      const result = await service.bulkCreate(
        'hotel-1',
        'room-1',
        dto,
        requester,
      );

      expect(txRepo.restore).toHaveBeenCalledWith('inventory-2');
      expect(result.items).toHaveLength(3);
    });

    it('rejects a customer', async () => {
      await expect(
        service.bulkCreate('hotel-1', 'room-1', dto, {
          sub: 'customer-1',
          roles: [RoleEnum.CUSTOMER],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('read operations', () => {
    it('lists inventory in a date range, ordered by date ascending', async () => {
      const first = makeInventory({ date: '2026-12-10' });
      const second = makeInventory({
        id: 'inventory-2',
        date: '2026-12-11',
        reserved_rooms: 3,
      });
      inventoryRepo.find.mockResolvedValueOnce([first, second]);

      const result = await service.findAll(
        'hotel-1',
        'room-1',
        {
          start_date: '2026-12-10',
          end_date: '2026-12-20',
        } as QueryRoomInventoriesDto,
        requester,
      );

      const options = inventoryRepo.find.mock.calls[0][0];
      expect(options.where).toMatchObject({ room_type_id: 'room-1' });
      expect(options.order).toEqual({ date: 'ASC' });
      expect(result).toHaveLength(2);
      expect(result[1]).toMatchObject({
        date: '2026-12-11',
        available_rooms: 7,
        bookable_rooms: 7,
      });
    });

    it('supports an open-ended lower or upper bound', async () => {
      await service.findAll(
        'hotel-1',
        'room-1',
        { start_date: '2026-12-10' } as QueryRoomInventoriesDto,
        requester,
      );

      expect(inventoryRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            room_type_id: 'room-1',
            date: expect.any(Object),
          }),
          order: { date: 'ASC' },
        }),
      );
    });

    it('rejects an inverted query range', async () => {
      await expect(
        service.findAll(
          'hotel-1',
          'room-1',
          {
            start_date: '2026-12-20',
            end_date: '2026-12-10',
          } as QueryRoomInventoriesDto,
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.find).not.toHaveBeenCalled();
    });

    it('retrieves inventory for one date', async () => {
      inventoryRepo.findOne.mockResolvedValueOnce(makeInventory());

      const result = await service.findOneByDate(
        'hotel-1',
        'room-1',
        '2026-12-10',
        requester,
      );

      expect(inventoryRepo.findOne).toHaveBeenCalledWith({
        where: { room_type_id: 'room-1', date: '2026-12-10' },
      });
      expect(result.date).toBe('2026-12-10');
    });

    it('reports a missing date as not found instead of fabricating inventory', async () => {
      await expect(
        service.findOneByDate('hotel-1', 'room-1', '2026-12-10', requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('retrieves inventory by id only within the requested room type', async () => {
      inventoryRepo.findOne.mockResolvedValueOnce(makeInventory());

      const result = await service.findOne(
        'hotel-1',
        'room-1',
        'inventory-1',
        requester,
      );

      expect(inventoryRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'inventory-1', room_type_id: 'room-1' },
      });
      expect(result.id).toBe('inventory-1');
    });

    it('hides inventory belonging to another room type', async () => {
      await expect(
        service.findOne('hotel-1', 'room-1', 'inventory-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('reports zero bookable rooms for a closed date', async () => {
      inventoryRepo.find.mockResolvedValueOnce([
        makeInventory({ is_closed: true, reserved_rooms: 2 }),
      ]);

      const [result] = await service.findAll(
        'hotel-1',
        'room-1',
        {} as QueryRoomInventoriesDto,
        requester,
      );

      expect(result).toMatchObject({
        available_rooms: 8,
        bookable_rooms: 0,
        is_closed: true,
      });
    });
  });

  describe('public availability', () => {
    const availabilityQuery: QueryPublicAvailabilityDto = {
      start_date: '2026-12-10',
      end_date: '2026-12-12',
    };

    it('returns one entry per date and treats missing dates as unavailable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      inventoryRepo.find.mockResolvedValueOnce([
        makeInventory({ date: '2026-12-10', reserved_rooms: 3 }),
        makeInventory({
          id: 'inventory-3',
          date: '2026-12-12',
          is_closed: true,
        }),
      ]);

      const result = await service.findPublicAvailability(
        'hotel-1',
        'room-1',
        availabilityQuery,
      );

      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', status: HotelStatus.APPROVED },
        select: { id: true },
      });
      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1', is_active: true },
      });
      expect(result.items).toEqual([
        {
          date: '2026-12-10',
          has_inventory: true,
          is_closed: false,
          available_rooms: 7,
          bookable_rooms: 7,
          price_per_night: '1500000.00',
        },
        {
          date: '2026-12-11',
          has_inventory: false,
          is_closed: false,
          available_rooms: 0,
          bookable_rooms: 0,
          price_per_night: null,
        },
        {
          date: '2026-12-12',
          has_inventory: true,
          is_closed: true,
          available_rooms: 10,
          bookable_rooms: 0,
          price_per_night: '1500000.00',
        },
      ]);

      for (const item of result.items) {
        expect(item).not.toHaveProperty('reserved_rooms');
        expect(item).not.toHaveProperty('total_rooms');
      }
    });

    it('hides room types of an unapproved hotel', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicAvailability('hotel-1', 'room-1', availabilityQuery),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(roomRepo.findOne).not.toHaveBeenCalled();
    });

    it('hides inactive room types', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      roomRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.findPublicAvailability('hotel-1', 'room-1', availabilityQuery),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(inventoryRepo.find).not.toHaveBeenCalled();
    });

    it('rejects an invalid public range before checking the hotel', async () => {
      await expect(
        service.findPublicAvailability('hotel-1', 'room-1', {
          start_date: '2026-12-20',
          end_date: '2026-12-10',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(hotelRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates the price without changing quantities', async () => {
      const inventory = makeInventory({ reserved_rooms: 4 });
      txRepo.findOne.mockResolvedValueOnce(inventory);

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { price_per_night: '1700000.00' } as UpdateRoomInventoryDto,
        requester,
      );

      expect(txRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'inventory-1', room_type_id: 'room-1' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          total_rooms: 10,
          reserved_rooms: 4,
          price_per_night: '1700000.00',
        }),
      );
      expect(result.price_per_night).toBe('1700000.00');
    });

    it('updates total rooms when it stays above reserved rooms', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 2 }));

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { total_rooms: 5 },
        requester,
      );

      expect(result.total_rooms).toBe(5);
      expect(result.reserved_rooms).toBe(2);
    });

    it('updates is_closed while preserving quantities and price', async () => {
      txRepo.findOne.mockResolvedValueOnce(
        makeInventory({ reserved_rooms: 3, price_per_night: '2000000.00' }),
      );

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { is_closed: true },
        requester,
      );

      expect(result).toMatchObject({
        total_rooms: 10,
        reserved_rooms: 3,
        price_per_night: '2000000.00',
        is_closed: true,
        bookable_rooms: 0,
      });
    });

    it('rejects total rooms below reserved rooms', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 6 }));

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'inventory-1',
          { total_rooms: 5 },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('rejects total rooms above the room type capacity', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory());

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'inventory-1',
          { total_rooms: 11 },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('ignores reserved_rooms supplied in an update body', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 2 }));

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { reserved_rooms: 9 } as unknown as UpdateRoomInventoryDto,
        requester,
      );

      expect(result.reserved_rooms).toBe(2);
      expect(txRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ reserved_rooms: 2 }),
      );
    });

    it("rejects updating another partner's inventory", async () => {
      hotelRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(
          'hotel-2',
          'room-1',
          'inventory-1',
          { total_rooms: 5 },
          requester,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects updating an inventory id from another room type', async () => {
      txRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'inventory-9',
          { total_rooms: 5 },
          requester,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('allows updates while the hotel is APPROVED', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.APPROVED }),
      );
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 2 }));

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { price_per_night: '1800000.00' },
        requester,
      );

      expect(result.price_per_night).toBe('1800000.00');
      expect(result.reserved_rooms).toBe(2);
    });

    it('reopens a closed inventory date so it becomes bookable again', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ is_closed: true }));

      const result = await service.update(
        'hotel-1',
        'room-1',
        'inventory-1',
        { is_closed: false },
        requester,
      );

      expect(result.is_closed).toBe(false);
      expect(result.bookable_rooms).toBe(10);
    });

    it('rejects updates while the hotel is not editable', async () => {
      hotelRepo.findOne.mockResolvedValueOnce(
        makeHotel({ status: HotelStatus.SUSPENDED }),
      );

      await expect(
        service.update(
          'hotel-1',
          'room-1',
          'inventory-1',
          { total_rooms: 5 },
          requester,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('soft deletes an inventory record without reservations', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory());

      const result = await service.remove(
        'hotel-1',
        'room-1',
        'inventory-1',
        requester,
      );

      expect(txRepo.softDelete).toHaveBeenCalledWith('inventory-1');
      expect(result).toBeNull();
    });

    it('rejects deletion when reservations exist', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 1 }));

      await expect(
        service.remove('hotel-1', 'room-1', 'inventory-1', requester),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(txRepo.softDelete).not.toHaveBeenCalled();
    });

    it('rejects deleting an inventory id from another room type', async () => {
      txRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.remove('hotel-1', 'room-1', 'inventory-9', requester),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(txRepo.softDelete).not.toHaveBeenCalled();
    });

    it('does not delete the room type or other dates', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory());

      await service.remove('hotel-1', 'room-1', 'inventory-1', requester);

      expect(roomRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'room-1', hotel_id: 'hotel-1' },
      });
      expect(txRepo.softDelete).toHaveBeenCalledTimes(1);
      expect(txRepo.softDelete).toHaveBeenCalledWith('inventory-1');
    });
  });

  describe('reservation primitives', () => {
    it('reserves rooms under a row lock', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 2 }));

      const result = await service.reserveRooms(
        'room-1',
        '2026-12-10',
        3,
      );

      expect(txRepo.findOne).toHaveBeenCalledWith({
        where: { room_type_id: 'room-1', date: '2026-12-10' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(result.reserved_rooms).toBe(5);
    });

    it('rejects a reservation on a closed date', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ is_closed: true }));

      await expect(
        service.reserveRooms('room-1', '2026-12-10', 1),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a reservation above total rooms', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 9 }));

      await expect(
        service.reserveRooms('room-1', '2026-12-10', 2),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a non-positive reservation quantity', async () => {
      await expect(
        service.reserveRooms('room-1', '2026-12-10', 0),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
    });

    it('rejects a reservation when the date has no inventory', async () => {
      txRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.reserveRooms('room-1', '2026-12-10', 1),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('releases rooms under a row lock', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 5 }));

      const result = await service.releaseRooms(
        'room-1',
        '2026-12-10',
        2,
      );

      expect(result.reserved_rooms).toBe(3);
    });

    it('rejects releasing more rooms than are reserved', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 1 }));

      await expect(
        service.releaseRooms('room-1', '2026-12-10', 2),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(txRepo.save).not.toHaveBeenCalled();
    });

    it('uses a caller transaction when one is supplied', async () => {
      txRepo.findOne.mockResolvedValueOnce(makeInventory({ reserved_rooms: 1 }));
      const externalManager = {
        getRepository: vi.fn(() => txRepo),
      } as unknown as Parameters<typeof service.reserveRooms>[3];

      await service.reserveRooms(
        'room-1',
        '2026-12-10',
        1,
        externalManager,
      );

      expect(inventoryRepo.manager.transaction).not.toHaveBeenCalled();
      expect(txRepo.findOne).toHaveBeenCalled();
    });
  });
});
