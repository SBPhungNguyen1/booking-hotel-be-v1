import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { PaymentStatus } from '../../common/enums/payment.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { BookingItemsService } from '../booking-items/booking-items.service.js';
import type { HotelEntity } from '../hotels/entities/hotel.entity.js';
import type { RoomInventoriesService } from '../room-inventories/room-inventories.service.js';
import type { RoomEntity } from '../rooms/entities/room.entity.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';
import { BookingsService } from './bookings.service.js';
import type { BookingStatusHistoryEntity } from './entities/booking-status-history.entity.js';
import type { BookingEntity } from './entities/booking.entity.js';

const makeBooking = (
  overrides: Partial<BookingEntity> = {},
): BookingEntity =>
  ({
    id: 'booking-1',
    booking_code: 'BK-0000000000000001',
    customer_id: 'customer-1',
    status: BookingStatus.PENDING,
    check_in_date: '2999-01-01',
    check_out_date: '2999-01-03',
    adults: 2,
    children: 0,
    guest_name: 'Nguyen Van A',
    guest_email: 'guest@example.com',
    guest_phone: '0901234567',
    subtotal: '441.00',
    discount_amount: '0.00',
    total_amount: '441.00',
    currency: 'VND',
    special_requests: null,
    expires_at: new Date('2999-01-01T00:15:00.000Z'),
    confirmed_at: null,
    cancelled_at: null,
    created_at: new Date('2999-01-01T00:00:00.000Z'),
    updated_at: new Date('2999-01-01T00:00:00.000Z'),
    items: [],
    payments: [],
    ...overrides,
  }) as BookingEntity;

const makeRoom = (overrides: Partial<RoomEntity> = {}): RoomEntity =>
  ({
    id: 'room-1',
    hotel_id: 'hotel-1',
    name: 'Deluxe',
    max_adults: 2,
    max_children: 1,
    total_rooms: 10,
    base_price: 100,
    currency: 'VND',
    is_active: true,
    ...overrides,
  }) as RoomEntity;

const makeDto = (
  overrides: Partial<CreateBookingDto> = {},
): CreateBookingDto =>
  ({
    hotel_id: 'hotel-1',
    check_in_date: '2999-01-01',
    check_out_date: '2999-01-03',
    adults: 2,
    children: 0,
    guest_name: 'Nguyen Van A',
    guest_email: 'guest@example.com',
    guest_phone: '0901234567',
    items: [
      {
        room_type_id: 'room-1',
        quantity: 2,
        adults: 2,
        children: 0,
      },
    ],
    ...overrides,
  }) as CreateBookingDto;

describe('BookingsService', () => {
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const txRepo = {
    findOne: vi.fn(),
    create: vi.fn((value: unknown) => value),
    save: vi.fn(),
  };

  const historyTxRepo = {
    create: vi.fn((value: unknown) => value),
    save: vi.fn(),
  };

  const bookingRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    createQueryBuilder: vi.fn(),
    manager: {
      transaction: vi.fn(),
      getRepository: vi.fn(),
    },
  };

  const historyRepo = { find: vi.fn() };
  const hotelRepo = { findOne: vi.fn() };
  const roomRepo = { find: vi.fn() };

  const inventoryService = {
    reserveRooms: vi.fn(),
    releaseRooms: vi.fn(),
    findForDates: vi.fn(),
  };

  const bookingItemsService = {
    createMany: vi.fn(),
    findItemsWithNights: vi.fn(),
  };

  const config = {
    get: vi.fn((key: string) => (key === 'TZ' ? 'Asia/Ho_Chi_Minh' : undefined)),
  };

  const i18n = { t: vi.fn((key: string) => key) };

  let service: BookingsService;

  beforeEach(() => {
    vi.clearAllMocks();

    // Resolve getRepository by comparing against the real entity classes.
    bookingRepo.manager.getRepository.mockImplementation(
      (entity: { name?: string }) =>
        entity?.name === 'BookingStatusHistoryEntity'
          ? historyTxRepo
          : txRepo,
    );
    bookingRepo.manager.transaction.mockImplementation(
      async (callback: (manager: unknown) => unknown) =>
        callback({ getRepository: bookingRepo.manager.getRepository }),
    );

    txRepo.findOne.mockResolvedValue(null);
    txRepo.save.mockImplementation(async (value: { id?: string }) => ({
      ...value,
      id: value.id ?? 'booking-1',
    }));
    historyTxRepo.save.mockResolvedValue({});

    service = new BookingsService(
      bookingRepo as unknown as Repository<BookingEntity>,
      historyRepo as unknown as Repository<BookingStatusHistoryEntity>,
      hotelRepo as unknown as Repository<HotelEntity>,
      roomRepo as unknown as Repository<RoomEntity>,
      inventoryService as unknown as RoomInventoriesService,
      bookingItemsService as unknown as BookingItemsService,
      config as unknown as ConfigService,
      i18n as unknown as I18nService,
    );
  });

  describe('create', () => {
    beforeEach(() => {
      hotelRepo.findOne.mockResolvedValue({ id: 'hotel-1' });
      roomRepo.find.mockResolvedValue([makeRoom()]);
      inventoryService.reserveRooms.mockResolvedValue({
        price_per_night: '100.50',
      });
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      historyRepo.find.mockResolvedValue([]);
    });

    it('rejects a requester without the customer role', async () => {
      await expect(service.create(makeDto(), admin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('rejects a check-in date in the past', async () => {
      await expect(
        service.create(
          makeDto({ check_in_date: '2000-01-01', check_out_date: '2000-01-03' }),
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a check-out date that is not after check-in', async () => {
      await expect(
        service.create(
          makeDto({ check_in_date: '2999-01-03', check_out_date: '2999-01-03' }),
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects duplicate room type items', async () => {
      const dto = makeDto({
        items: [
          { room_type_id: 'room-1', quantity: 1, adults: 1 },
          { room_type_id: 'room-1', quantity: 1, adults: 1 },
        ],
      });

      await expect(service.create(dto, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a hotel that is not approved', async () => {
      hotelRepo.findOne.mockResolvedValue(null);

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(hotelRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'hotel-1', status: HotelStatus.APPROVED },
        select: { id: true },
      });
    });

    it('rejects a room type that is inactive or belongs to another hotel', async () => {
      roomRepo.find.mockResolvedValue([]);

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects occupancy above the room type limits', async () => {
      const dto = makeDto({
        adults: 3,
        items: [{ room_type_id: 'room-1', quantity: 1, adults: 3 }],
      });

      await expect(service.create(dto, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects booking guest counts that do not match the items', async () => {
      const dto = makeDto({ adults: 5 });

      await expect(service.create(dto, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects room types with different currencies', async () => {
      roomRepo.find.mockResolvedValue([
        makeRoom(),
        makeRoom({ id: 'room-2', currency: 'USD' }),
      ]);

      const dto = makeDto({
        items: [
          { room_type_id: 'room-1', quantity: 1, adults: 1 },
          { room_type_id: 'room-2', quantity: 1, adults: 1 },
        ],
        adults: 2,
      });

      await expect(service.create(dto, customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('reserves every occupied night and snapshots nightly prices', async () => {
      inventoryService.reserveRooms
        .mockResolvedValueOnce({ price_per_night: '100.50' })
        .mockResolvedValueOnce({ price_per_night: '120.00' });

      const result = await service.create(makeDto(), customer);

      expect(inventoryService.reserveRooms).toHaveBeenNthCalledWith(
        1,
        'room-1',
        '2999-01-01',
        2,
        expect.anything(),
      );
      expect(inventoryService.reserveRooms).toHaveBeenNthCalledWith(
        2,
        'room-1',
        '2999-01-02',
        2,
        expect.anything(),
      );

      const prepared = bookingItemsService.createMany.mock.calls[0][2][0];
      expect(prepared.nights).toEqual([
        {
          stay_date: '2999-01-01',
          unit_price: '100.50',
          quantity: 2,
          subtotal: '201.00',
        },
        {
          stay_date: '2999-01-02',
          unit_price: '120.00',
          quantity: 2,
          subtotal: '240.00',
        },
      ]);
      expect(prepared.subtotal).toBe('441.00');
      expect(prepared.unit_price_snapshot).toBe('100.50');
      expect(result).toBeDefined();
    });

    it('turns unavailable inventory into a booking error and rolls back', async () => {
      inventoryService.reserveRooms.mockRejectedValue(
        new NotFoundException('errors.roomInventory.notFound'),
      );

      await expect(service.create(makeDto(), customer)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(txRepo.save).not.toHaveBeenCalled();
      expect(bookingItemsService.createMany).not.toHaveBeenCalled();
    });

    it('maps a monetary overflow to a bad request', async () => {
      inventoryService.reserveRooms.mockResolvedValue({
        price_per_night: '9999999999.99',
      });

      await expect(
        service.create(
          makeDto({
            items: [{ room_type_id: 'room-1', quantity: 2, adults: 2 }],
          }),
          customer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('reads and authorization', () => {
    it('hides another customer booking behind a 404', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );
      historyRepo.find.mockResolvedValue([]);

      await expect(
        service.findOne('booking-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets an admin read any booking', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );
      historyRepo.find.mockResolvedValue([]);

      const result = await service.adminFindOne('booking-1', admin);

      expect(result.id).toBe('booking-1');
    });

    it('rejects a non-admin on the admin read path', async () => {
      await expect(
        service.adminFindOne('booking-1', customer),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('cancel', () => {
    const makeNights = () => [
      {
        room_type_id: 'room-1',
        nights: [
          { stay_date: '2999-01-01', quantity: 2 },
          { stay_date: '2999-01-02', quantity: 2 },
        ],
      },
    ];

    beforeEach(() => {
      bookingItemsService.findItemsWithNights.mockResolvedValue(makeNights());
      inventoryService.releaseRooms.mockResolvedValue({});
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      historyRepo.find.mockResolvedValue([]);
    });

    it('releases inventory from persisted snapshots exactly once', async () => {
      txRepo.findOne.mockResolvedValue(makeBooking());

      await service.cancel('booking-1', customer);

      expect(inventoryService.releaseRooms).toHaveBeenNthCalledWith(
        1,
        'room-1',
        '2999-01-01',
        2,
        expect.anything(),
      );
      expect(inventoryService.releaseRooms).toHaveBeenNthCalledWith(
        2,
        'room-1',
        '2999-01-02',
        2,
        expect.anything(),
      );
      expect(historyTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          old_status: BookingStatus.PENDING,
          new_status: BookingStatus.CANCELLED,
        }),
      );
    });

    it('does not release inventory for another customer booking', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(
        service.cancel('booking-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });

    it('refuses to cancel an already cancelled booking without releasing again', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({ status: BookingStatus.CANCELLED }),
      );

      await expect(
        service.cancel('booking-1', customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });

    it('refuses to cancel after check-in', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({ check_in_date: '2000-01-01' }),
      );

      await expect(
        service.cancel('booking-1', customer),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });
  });

  describe('expiration', () => {
    beforeEach(() => {
      bookingItemsService.findItemsWithNights.mockResolvedValue([
        {
          room_type_id: 'room-1',
          nights: [{ stay_date: '2999-01-01', quantity: 1 }],
        },
      ]);
      inventoryService.releaseRooms.mockResolvedValue({});
    });

    it('expires a pending booking whose expiry passed', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({ expires_at: new Date('2000-01-01T00:00:00.000Z') }),
      );

      const expired = await service.expireBookingById('booking-1');

      expect(expired).toBe(true);
      expect(inventoryService.releaseRooms).toHaveBeenCalledTimes(1);
      expect(historyTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ new_status: BookingStatus.EXPIRED }),
      );
    });

    it('does not touch a confirmed booking', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({
          status: BookingStatus.CONFIRMED,
          expires_at: new Date('2000-01-01T00:00:00.000Z'),
        }),
      );

      const expired = await service.expireBookingById('booking-1');

      expect(expired).toBe(false);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });

    it('does not expire a booking before its expiry time', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({ expires_at: new Date('2999-01-01T00:00:00.000Z') }),
      );

      const expired = await service.expireBookingById('booking-1');

      expect(expired).toBe(false);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });

    it('does not release twice when the booking is already expired', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({
          status: BookingStatus.EXPIRED,
          expires_at: new Date('2000-01-01T00:00:00.000Z'),
        }),
      );

      const expired = await service.expireBookingById('booking-1');

      expect(expired).toBe(false);
      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
    });
  });

  describe('quote', () => {
    const quoteDto = () => ({
      hotel_id: 'hotel-1',
      check_in_date: '2999-01-01',
      check_out_date: '2999-01-03',
      adults: 2,
      children: 0,
      items: [
        { room_type_id: 'room-1', quantity: 2, adults: 2, children: 0 },
      ],
    });

    it('prices every occupied night without reserving inventory', async () => {
      hotelRepo.findOne.mockResolvedValue({ id: 'hotel-1' });
      roomRepo.find.mockResolvedValue([makeRoom()]);
      inventoryService.findForDates.mockResolvedValue([
        {
          date: '2999-01-01',
          price_per_night: '100.50',
          total_rooms: 5,
          reserved_rooms: 0,
          is_closed: false,
        },
        {
          date: '2999-01-02',
          price_per_night: '120.00',
          total_rooms: 5,
          reserved_rooms: 1,
          is_closed: false,
        },
      ]);

      const result = await service.quote(quoteDto());

      expect(inventoryService.reserveRooms).not.toHaveBeenCalled();
      expect(result.is_available).toBe(true);
      expect(result.nights).toBe(2);
      expect(result.items[0].nights.map((night) => night.subtotal)).toEqual([
        '201.00',
        '240.00',
      ]);
      expect(result.items[0].subtotal).toBe('441.00');
      expect(result.discount_amount).toBe('0.00');
      expect(result.total_amount).toBe('441.00');
    });

    it('reports unavailable nights when inventory is closed', async () => {
      hotelRepo.findOne.mockResolvedValue({ id: 'hotel-1' });
      roomRepo.find.mockResolvedValue([makeRoom()]);
      inventoryService.findForDates.mockResolvedValue([
        {
          date: '2999-01-01',
          price_per_night: '100.50',
          total_rooms: 5,
          reserved_rooms: 5,
          is_closed: true,
        },
      ]);

      const result = await service.quote(quoteDto());

      expect(result.is_available).toBe(false);
      expect(result.items[0].is_available).toBe(false);
      expect(result.items[0].nights[0].is_closed).toBe(true);
    });
  });

  describe('cancellation with a successful payment', () => {
    it('refuses to cancel a paid booking without releasing inventory', async () => {
      txRepo.findOne
        .mockResolvedValueOnce(makeBooking())
        .mockResolvedValueOnce({
          id: 'payment-1',
          status: PaymentStatus.SUCCESS,
        });

      await expect(
        service.cancel('booking-1', customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(inventoryService.releaseRooms).not.toHaveBeenCalled();
      expect(historyTxRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('completion', () => {
    it('completes a confirmed booking after check-out', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({
          status: BookingStatus.CONFIRMED,
          check_in_date: '2000-01-01',
          check_out_date: '2000-01-03',
        }),
      );

      const completed = await service.completeBookingById('booking-1');

      expect(completed).toBe(true);
      expect(historyTxRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          old_status: BookingStatus.CONFIRMED,
          new_status: BookingStatus.COMPLETED,
        }),
      );
    });

    it('does not complete a booking before check-out', async () => {
      txRepo.findOne.mockResolvedValue(
        makeBooking({
          status: BookingStatus.CONFIRMED,
          check_out_date: '2999-01-03',
        }),
      );

      const completed = await service.completeBookingById('booking-1');

      expect(completed).toBe(false);
      expect(historyTxRepo.save).not.toHaveBeenCalled();
    });
  });
});
