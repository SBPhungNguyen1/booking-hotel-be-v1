// Integration tests for the booking workflow against a real PostgreSQL
// database. They use a dedicated database and are skipped when the configured
// PostgreSQL server is unreachable, so `npm test` still works without Docker.
import 'dotenv/config';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import { DataSource } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { PaymentMethod, PaymentStatus } from '../../common/enums/payment.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { addMoney, multiplyMoney } from '../../common/utils/money.util.js';
import { todayInTimeZone } from '../../common/utils/calendar-date.util.js';
import { BookingItemNightsService } from '../booking-item-nights/booking-item-nights.service.js';
import { BookingItemNightEntity } from '../booking-item-nights/entities/booking-item-night.entity.js';
import { BookingItemsService } from '../booking-items/booking-items.service.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { HotelsService } from '../hotels/hotels.service.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { CashProvider } from '../payments/providers/cash.provider.js';
import { MomoProvider } from '../payments/providers/momo.provider.js';
import { PaymentProviderRegistry } from '../payments/providers/payment-provider.registry.js';
import { StripeProvider } from '../payments/providers/stripe.provider.js';
import { RoomInventoriesService } from '../room-inventories/room-inventories.service.js';
import { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { BookingsService } from './bookings.service.js';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity.js';
import { BookingEntity } from './entities/booking.entity.js';

// Every concrete entity is registered so TypeORM can resolve all relations.
import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { UserTokenEntity } from '../auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../auth/entities/oauth-account.entity.js';
import { CategoryEntity } from '../categories/entities/category.entity.js';
import { HotelImageEntity } from '../hotel-images/entities/hotel-image.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { RoomImageEntity } from '../room-images/entities/room-image.entity.js';

const TEST_DATABASE = 'booking_hotel_test_db';
const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const ENTITIES = [
  AmenityEntity,
  UserTokenEntity,
  OAuthAccountEntity,
  BookingItemNightEntity,
  BookingItemEntity,
  BookingStatusHistoryEntity,
  BookingEntity,
  CategoryEntity,
  HotelImageEntity,
  HotelEntity,
  PartnerEntity,
  PaymentEntity,
  RoleEntity,
  RoomImageEntity,
  RoomInventoryEntity,
  RoomEntity,
  UserEntity,
];

async function prepareDataSource(): Promise<DataSource | null> {
  const host = process.env.DB_HOST;

  if (!host) {
    return null;
  }

  const port = Number(process.env.DB_PORT ?? 5432);
  const username = process.env.DB_USERNAME;
  const password = process.env.DB_PASSWORD;

  const admin = new DataSource({
    type: 'postgres',
    host,
    port,
    username,
    password,
    database: 'postgres',
    connectTimeoutMS: 3_000,
  });

  try {
    await admin.initialize();
    const existing = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DATABASE],
    );

    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${TEST_DATABASE}"`);
    }
  } catch (error) {
    console.error('[booking integration] PostgreSQL admin connection failed', error);
    return null;
  } finally {
    await admin.destroy().catch(() => undefined);
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host,
    port,
    username,
    password,
    database: TEST_DATABASE,
    entities: ENTITIES,
    synchronize: true,
    logging: false,
  });

  try {
    await dataSource.initialize();
  } catch (error) {
    console.error('[booking integration] test DataSource failed', error);
    return null;
  }

  return dataSource;
}

const dataSource = await prepareDataSource();
const describeDatabase = dataSource ? describe : describe.skip;

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));

  return shifted.toISOString().slice(0, 10);
}

describeDatabase('Booking workflow (PostgreSQL integration)', () => {
  const db = dataSource;

  if (!db) {
    return;
  }

  const customer = { sub: '', roles: [RoleEnum.CUSTOMER] };
  const otherCustomer = { sub: '', roles: [RoleEnum.CUSTOMER] };
  const admin = { sub: '', roles: [RoleEnum.ADMIN] };

  const config = {
    get: (key: string) =>
      key === 'TZ'
        ? TIME_ZONE
        : key === 'BOOKING_EXPIRATION_MINUTES'
          ? '15'
          : undefined,
  };

  const i18n = {
    t: (key: string, options?: { args?: Record<string, unknown> }) =>
      options?.args ? `${key}:${JSON.stringify(options.args)}` : key,
  };

  const bookingRepo = db.getRepository(BookingEntity);
  const historyRepo = db.getRepository(BookingStatusHistoryEntity);
  const hotelRepo = db.getRepository(HotelEntity);
  const roomRepo = db.getRepository(RoomEntity);
  const inventoryRepo = db.getRepository(RoomInventoryEntity);
  const partnerRepo = db.getRepository(PartnerEntity);
  const itemRepo = db.getRepository(BookingItemEntity);
  const nightRepo = db.getRepository(BookingItemNightEntity);
  const paymentRepo = db.getRepository(PaymentEntity);
  const userRepo = db.getRepository(UserEntity);

  const inventoryService = new RoomInventoriesService(
    inventoryRepo,
    roomRepo,
    hotelRepo,
    partnerRepo,
    i18n as unknown as I18nService,
  );
  const nightsService = new BookingItemNightsService(
    nightRepo,
    itemRepo,
    bookingRepo,
    i18n as unknown as I18nService,
  );
  const itemsService = new BookingItemsService(
    itemRepo,
    bookingRepo,
    nightsService,
    i18n as unknown as I18nService,
  );
  const bookingsService = new BookingsService(
    bookingRepo,
    historyRepo,
    hotelRepo,
    roomRepo,
    inventoryService,
    itemsService,
    config as unknown as ConfigService,
    i18n as unknown as I18nService,
    partnerRepo,
  );
  const providerRegistry = new PaymentProviderRegistry(
    new CashProvider(i18n as unknown as I18nService),
    new StripeProvider(
      {
        get: (key: string) =>
          key === 'STRIPE_ENABLED' ? 'false' : undefined,
      } as unknown as ConfigService,
      i18n as unknown as I18nService,
    ),
    new MomoProvider(
      {
        get: (key: string) =>
          key === 'MOMO_ENABLED' ? 'false' : undefined,
      } as unknown as ConfigService,
      i18n as unknown as I18nService,
    ),
    i18n as unknown as I18nService,
  );
  const paymentsService = new PaymentsService(
    paymentRepo,
    bookingRepo,
    bookingsService,
    i18n as unknown as I18nService,
    providerRegistry,
    partnerRepo,
  );
  const hotelsService = new HotelsService(
    hotelRepo,
    partnerRepo,
    db.getRepository(AmenityEntity),
    db.getRepository(HotelImageEntity),
    i18n as unknown as I18nService,
  );

  const today = todayInTimeZone(TIME_ZONE);
  const checkIn = addDays(today, 1);
  const checkOut = addDays(today, 3);

  async function seedUser(email: string): Promise<UserEntity> {
    return userRepo.save(
      userRepo.create({
        email,
        password_hash: 'not-used',
        full_name: 'Integration Test',
        is_email_verified: true,
        is_active: true,
      }),
    );
  }

  async function seedHotelAndRoom(): Promise<{
    hotel: HotelEntity;
    room: RoomEntity;
    partnerUser: UserEntity;
  }> {
    const partnerUser = await seedUser(`partner-${Date.now()}@example.com`);
    const partner = await partnerRepo.save(
      partnerRepo.create({
        user_id: partnerUser.id,
        business_name: 'Integration Partner',
      }),
    );
    const hotel = await hotelRepo.save(
      hotelRepo.create({
        partner_id: partner.id,
        name: 'Integration Hotel',
        slug: `integration-hotel-${Date.now()}-${Math.random()}`,
        hotel_type: 'HOTEL',
        address: '1 Integration Street',
        city: 'Ho Chi Minh City',
        country: 'VN',
        status: HotelStatus.APPROVED,
      }),
    );
    const room = await roomRepo.save(
      roomRepo.create({
        hotel_id: hotel.id,
        name: 'Deluxe Room',
        max_adults: 2,
        max_children: 1,
        total_rooms: 5,
        base_price: 100,
        currency: 'VND',
        is_active: true,
      }),
    );

    return { hotel, room, partnerUser };
  }

  async function seedInventory(
    roomId: string,
    date: string,
    overrides: Partial<RoomInventoryEntity> = {},
  ): Promise<RoomInventoryEntity> {
    return inventoryRepo.save(
      inventoryRepo.create({
        room_type_id: roomId,
        date,
        total_rooms: 5,
        reserved_rooms: 0,
        price_per_night: '100.00',
        is_closed: false,
        ...overrides,
      }),
    );
  }

  function makeDto(
    hotelId: string,
    roomId: string,
    overrides: Record<string, unknown> = {},
  ) {
    return {
      hotel_id: hotelId,
      check_in_date: checkIn,
      check_out_date: checkOut,
      adults: 2,
      children: 0,
      guest_name: 'Guest Name',
      guest_email: 'guest@example.com',
      guest_phone: '0901234567',
      items: [{ room_type_id: roomId, quantity: 1, adults: 2, children: 0 }],
      ...overrides,
    };
  }

  beforeAll(async () => {
    customer.sub = (await seedUser('customer@example.com')).id;
    otherCustomer.sub = (await seedUser('other@example.com')).id;
    admin.sub = (await seedUser('admin@example.com')).id;
  });

  beforeEach(async () => {
    await db.query(
      `TRUNCATE TABLE
        "booking_status_history",
        "payments",
        "booking_item_nights",
        "booking_items",
        "bookings",
        "room_inventories",
        "room_types",
        "hotels",
        "partner_profiles",
        "users"
      RESTART IDENTITY CASCADE`,
    );

    customer.sub = (await seedUser('customer@example.com')).id;
    otherCustomer.sub = (await seedUser('other@example.com')).id;
    admin.sub = (await seedUser('admin@example.com')).id;
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('booking creation', () => {
    it('reserves every occupied night and snapshots nightly prices', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn, { price_per_night: '100.00' });
      await seedInventory(room.id, addDays(checkIn, 1), {
        price_per_night: '120.00',
      });

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id, {
          adults: 4,
          items: [
            { room_type_id: room.id, quantity: 2, adults: 4, children: 0 },
          ],
        }) as never,
        customer,
      );

      expect(booking.status).toBe(BookingStatus.PENDING);
      expect(booking.subtotal).toBe('440.00');
      expect(booking.total_amount).toBe('440.00');
      expect(booking.currency).toBe('VND');
      expect(booking.items).toHaveLength(1);
      expect(booking.items[0].nights).toEqual([
        expect.objectContaining({
          stay_date: checkIn,
          unit_price: '100.00',
          quantity: 2,
          subtotal: '200.00',
        }),
        expect.objectContaining({
          stay_date: addDays(checkIn, 1),
          unit_price: '120.00',
          quantity: 2,
          subtotal: '240.00',
        }),
      ]);
      expect(booking.items[0].subtotal).toBe('440.00');

      const inventories = await inventoryRepo.find({
        where: { room_type_id: room.id },
        order: { date: 'ASC' },
      });
      expect(inventories.map((row) => row.reserved_rooms)).toEqual([2, 2]);

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
      });
      expect(history).toHaveLength(1);
      expect(history[0].old_status).toBeNull();
      expect(history[0].new_status).toBe(BookingStatus.PENDING);
    });

    it('rolls back the whole booking when one night is unavailable', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1), {
        total_rooms: 1,
        reserved_rooms: 1,
      });

      await expect(
        bookingsService.create(makeDto(hotel.id, room.id) as never, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(await bookingRepo.count()).toBe(0);
      expect(await itemRepo.count()).toBe(0);
      expect(await nightRepo.count()).toBe(0);
      expect(await historyRepo.count()).toBe(0);

      const firstNight = await inventoryRepo.findOneByOrFail({
        room_type_id: room.id,
        date: checkIn,
      });
      expect(firstNight.reserved_rooms).toBe(0);
    });

    it('treats missing inventory as unavailable without creating it', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);

      await expect(
        bookingsService.create(makeDto(hotel.id, room.id) as never, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(await inventoryRepo.count()).toBe(1);
      expect(await bookingRepo.count()).toBe(0);
    });

    it('treats closed inventory as unavailable', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn, { is_closed: true });
      await seedInventory(room.id, addDays(checkIn, 1));

      await expect(
        bookingsService.create(makeDto(hotel.id, room.id) as never, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(await bookingRepo.count()).toBe(0);
    });

    it('never lets concurrent requests overbook the last room', async () => {      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn, { total_rooms: 1 });
      await seedInventory(room.id, addDays(checkIn, 1), { total_rooms: 1 });

      const results = await Promise.allSettled([
        bookingsService.create(makeDto(hotel.id, room.id) as never, customer),
        bookingsService.create(
          makeDto(hotel.id, room.id) as never,
          otherCustomer,
        ),
      ]);

      const fulfilled = results.filter(
        (result) => result.status === 'fulfilled',
      );
      const rejected = results.filter((result) => result.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(await bookingRepo.count()).toBe(1);

      const inventories = await inventoryRepo.find({
        where: { room_type_id: room.id },
      });
      expect(inventories.every((row) => row.reserved_rooms === 1)).toBe(true);
    });

    it('lists a multi-item booking once with all items and nights', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      const secondRoom = await roomRepo.save(
        roomRepo.create({
          hotel_id: hotel.id,
          name: 'Suite',
          max_adults: 2,
          max_children: 0,
          total_rooms: 5,
          base_price: 200,
          currency: 'VND',
          is_active: true,
        }),
      );

      for (const roomId of [room.id, secondRoom.id]) {
        await seedInventory(roomId, checkIn, { price_per_night: '100.00' });
        await seedInventory(roomId, addDays(checkIn, 1), {
          price_per_night: '120.00',
        });
      }

      await bookingsService.create(
        makeDto(hotel.id, room.id, {
          adults: 4,
          items: [
            { room_type_id: room.id, quantity: 1, adults: 2, children: 0 },
            {
              room_type_id: secondRoom.id,
              quantity: 1,
              adults: 2,
              children: 0,
            },
          ],
        }) as never,
        customer,
      );

      const page = await bookingsService.findMyBookings(
        { page: 1, limit: 10 } as never,
        customer,
      );

      expect(page.meta.total).toBe(1);
      expect(page.meta.total_pages).toBe(1);
      expect(page.items).toHaveLength(1);
      expect(page.items[0].items).toHaveLength(2);
      expect(
        page.items[0].items.every((item) => item.nights.length === 2),
      ).toBe(true);
      expect(page.items[0].subtotal).toBe('440.00');
    });
  });

  describe('cancellation and expiration', () => {
    it('cancels once and releases inventory exactly once', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      const cancelled = await bookingsService.cancel(booking.id, customer);
      expect(cancelled.status).toBe(BookingStatus.CANCELLED);

      const inventories = await inventoryRepo.find({
        where: { room_type_id: room.id },
      });
      expect(inventories.every((row) => row.reserved_rooms === 0)).toBe(true);

      await expect(
        bookingsService.cancel(booking.id, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      const afterSecond = await inventoryRepo.find({
        where: { room_type_id: room.id },
      });
      expect(afterSecond.every((row) => row.reserved_rooms === 0)).toBe(true);

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
        order: { created_at: 'ASC' },
      });
      expect(
        history.filter((row) => row.new_status === BookingStatus.CANCELLED),
      ).toHaveLength(1);
    });

    it('expires a pending booking once and releases inventory once', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      await bookingRepo.update(booking.id, {
        expires_at: new Date(Date.now() - 60_000),
      });

      expect(await bookingsService.expireBookingById(booking.id)).toBe(true);
      expect(await bookingsService.expireBookingById(booking.id)).toBe(false);

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.status).toBe(BookingStatus.EXPIRED);

      const inventories = await inventoryRepo.find({
        where: { room_type_id: room.id },
      });
      expect(inventories.every((row) => row.reserved_rooms === 0)).toBe(true);

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
      });
      expect(
        history.filter((row) => row.new_status === BookingStatus.EXPIRED),
      ).toHaveLength(1);
    });

    it('keeps historical nightly prices after inventory prices change', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn, { price_per_night: '100.00' });
      await seedInventory(room.id, addDays(checkIn, 1), {
        price_per_night: '120.00',
      });

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      await inventoryRepo.update(
        { room_type_id: room.id, date: checkIn },
        { price_per_night: '999.00' },
      );

      const reloaded = await bookingsService.findOne(booking.id, customer);
      expect(reloaded.items[0].nights[0].unit_price).toBe('100.00');
      expect(reloaded.items[0].subtotal).toBe('220.00');
    });
  });

  describe('payments', () => {
    it('confirms the booking once for duplicate success notifications', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      const attempt = await paymentsService.createAttempt(booking.id, {
        payment_method: PaymentMethod.MOCK,
        amount: booking.total_amount,
        currency: booking.currency,
      });

      const first = await paymentsService.processSuccess(attempt.id, {
        transaction_reference: 'GW-1',
      });
      const second = await paymentsService.processSuccess(attempt.id, {
        transaction_reference: 'GW-1',
      });

      expect(first.status).toBe(PaymentStatus.SUCCESS);
      expect(second.status).toBe(PaymentStatus.SUCCESS);

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.status).toBe(BookingStatus.CONFIRMED);
      expect(stored.confirmed_at).not.toBeNull();

      const successPayments = await paymentRepo.find({
        where: { booking_id: booking.id, status: PaymentStatus.SUCCESS },
      });
      expect(successPayments).toHaveLength(1);

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
      });
      expect(
        history.filter((row) => row.new_status === BookingStatus.CONFIRMED),
      ).toHaveLength(1);
    });

    it('does not cancel a booking when a payment fails', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      const attempt = await paymentsService.createAttempt(booking.id, {
        payment_method: PaymentMethod.MOCK,
        amount: booking.total_amount,
        currency: booking.currency,
      });

      const failed = await paymentsService.processFailure(attempt.id, {});
      expect(failed.status).toBe(PaymentStatus.FAILED);

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.status).toBe(BookingStatus.PENDING);

      // A failed attempt does not block a new one.
      const retry = await paymentsService.createAttempt(booking.id, {
        payment_method: PaymentMethod.MOCK,
        amount: booking.total_amount,
        currency: booking.currency,
      });
      expect(retry.status).toBe(PaymentStatus.PENDING);
    });

    it('rejects an amount or currency that does not match the booking', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      await expect(
        paymentsService.createAttempt(booking.id, {
          payment_method: PaymentMethod.MOCK,
          amount: '1.00',
          currency: booking.currency,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        paymentsService.createAttempt(booking.id, {
          payment_method: PaymentMethod.MOCK,
          amount: booking.total_amount,
          currency: 'USD',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('authorization', () => {
    it('hides another customer booking and its payments', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      await expect(
        bookingsService.findOne(booking.id, otherCustomer),
      ).rejects.toBeInstanceOf(NotFoundException);

      await expect(
        paymentsService.findForBooking(booking.id, otherCustomer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets an admin read any booking', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      const result = await bookingsService.adminFindOne(booking.id, admin);
      expect(result.id).toBe(booking.id);
    });
  });

  describe('pricing helpers', () => {
    it('adds and multiplies decimal money without floating point drift', () => {
      expect(multiplyMoney('0.10', 3)).toBe('0.30');
      expect(addMoney(['0.10', '0.20'])).toBe('0.30');
    });
  });

  describe('quote', () => {
    it('matches the created booking total without reserving inventory', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn, { price_per_night: '100.00' });
      await seedInventory(room.id, addDays(checkIn, 1), {
        price_per_night: '120.00',
      });

      const quote = await bookingsService.quote({
        hotel_id: hotel.id,
        check_in_date: checkIn,
        check_out_date: checkOut,
        adults: 2,
        children: 0,
        items: [
          { room_type_id: room.id, quantity: 1, adults: 2, children: 0 },
        ],
      } as never);

      expect(quote.total_amount).toBe('220.00');
      expect(quote.nights).toBe(2);
      expect(quote.items[0].nights).toHaveLength(2);

      const before = await inventoryRepo.find({
        where: { room_type_id: room.id },
      });
      expect(before.every((row) => row.reserved_rooms === 0)).toBe(true);

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      expect(booking.total_amount).toBe(quote.total_amount);
    });
  });

  describe('availability aggregation', () => {
    it('checks every night for the requested quantity', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const available = await inventoryService.checkAvailability({
        hotel_id: hotel.id,
        check_in_date: checkIn,
        check_out_date: checkOut,
        items: [{ room_type_id: room.id, quantity: 2 }],
      } as never);

      expect(available.is_available).toBe(true);
      expect(available.items[0].nights).toHaveLength(2);

      const tooMany = await inventoryService.checkAvailability({
        hotel_id: hotel.id,
        check_in_date: checkIn,
        check_out_date: checkOut,
        items: [{ room_type_id: room.id, quantity: 6 }],
      } as never);

      expect(tooMany.is_available).toBe(false);
      expect(tooMany.items[0].is_available).toBe(false);
    });
  });

  describe('stay-aware search', () => {
    const search = (hotelId: string) =>
      ({
        page: 1,
        limit: 10,
        hotel_id: hotelId,
        check_in_date: checkIn,
        check_out_date: checkOut,
        adults: 2,
        children: 0,
        rooms: 1,
      }) as never;

    it('returns a hotel only when every night has inventory', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const result = await hotelsService.searchAvailable(search(hotel.id));

      expect(result.items.map((item) => item.id)).toContain(hotel.id);
    });

    it('excludes a hotel that has a closed night', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1), { is_closed: true });

      const result = await hotelsService.searchAvailable(search(hotel.id));

      expect(result.items.map((item) => item.id)).not.toContain(hotel.id);
    });

    it('sorts by the cheapest available nightly price', async () => {
      const expensive = await seedHotelAndRoom();
      const cheap = await seedHotelAndRoom();

      for (const date of [checkIn, addDays(checkIn, 1)]) {
        await seedInventory(expensive.room.id, date, {
          price_per_night: '200.00',
        });
        await seedInventory(cheap.room.id, date, {
          price_per_night: '50.00',
        });
      }

      const result = await hotelsService.searchAvailable({
        page: 1,
        limit: 10,
        check_in_date: checkIn,
        check_out_date: checkOut,
        adults: 2,
        children: 0,
        rooms: 1,
        sort_by: 'price',
        order: 'ASC',
      } as never);

      expect(result.items.map((item) => item.id)).toEqual([
        cheap.hotel.id,
        expensive.hotel.id,
      ]);

      await expect(
        hotelsService.findPublicAll({ sort_by: 'price' } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('cash payment', () => {
    it('creates a pending cash payment, confirms the booking and records collection', async () => {
      const { hotel, room, partnerUser } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      const initiated = await paymentsService.initiatePayment(
        booking.id,
        { payment_method: PaymentMethod.CASH },
        customer,
      );

      expect(initiated.payment_url).toBeNull();
      expect(initiated.status).toBe(PaymentStatus.PENDING);

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.status).toBe(BookingStatus.CONFIRMED);
      expect(stored.expires_at).toBeNull();

      const attempts = await paymentsService.findForBooking(
        booking.id,
        customer,
      );
      expect(attempts).toHaveLength(1);
      expect(attempts[0].payment_method).toBe(PaymentMethod.CASH);
      expect(attempts[0].status).toBe(PaymentStatus.PENDING);

      const partnerRequester = {
        sub: partnerUser.id,
        roles: [RoleEnum.PARTNER],
      };

      await expect(
        paymentsService.confirmCashCollection(
          booking.id,
          initiated.payment_id,
          customer,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const collected = await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        partnerRequester,
      );

      expect(collected.status).toBe(PaymentStatus.SUCCESS);
      expect(collected.collected_by_id).toBe(partnerUser.id);
      expect(collected.collected_at).toBeInstanceOf(Date);

      const repeated = await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        partnerRequester,
      );
      expect(repeated.status).toBe(PaymentStatus.SUCCESS);

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
      });
      expect(
        history.filter((row) => row.new_status === BookingStatus.CONFIRMED),
      ).toHaveLength(1);
      expect(await bookingsService.expireBookingById(booking.id)).toBe(false);
    });

    it('rejects collection by a partner that does not own the hotel', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      const initiated = await paymentsService.initiatePayment(
        booking.id,
        { payment_method: PaymentMethod.CASH },
        customer,
      );
      const outsider = await seedUser(`outsider-${Date.now()}@example.com`);

      await expect(
        paymentsService.confirmCashCollection(
          booking.id,
          initiated.payment_id,
          { sub: outsider.id, roles: [RoleEnum.PARTNER] },
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('partner and admin booking access', () => {
    it('scopes partner listing and detail to owned hotels', async () => {
      const { hotel, room, partnerUser } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      const owner = { sub: partnerUser.id, roles: [RoleEnum.PARTNER] };

      const list = await bookingsService.partnerFindAll(
        { page: 1, limit: 10 } as never,
        owner,
      );
      expect(list.meta.total).toBe(1);
      expect(list.items[0].id).toBe(booking.id);

      const detail = await bookingsService.partnerFindOne(booking.id, owner);
      expect(detail.id).toBe(booking.id);

      const outsiderUser = await seedUser(
        `outsider-${Date.now()}@example.com`,
      );
      const outsider = {
        sub: outsiderUser.id,
        roles: [RoleEnum.PARTNER],
      };

      const empty = await bookingsService.partnerFindAll(
        { page: 1, limit: 10 } as never,
        outsider,
      );
      expect(empty.meta.total).toBe(0);

      await expect(
        bookingsService.partnerFindOne(booking.id, outsider),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        bookingsService.partnerCancel(booking.id, outsider),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses partner and admin cancellation of a paid booking', async () => {
      const { hotel, room, partnerUser } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      const initiated = await paymentsService.initiatePayment(
        booking.id,
        { payment_method: PaymentMethod.CASH },
        customer,
      );
      await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        { sub: partnerUser.id, roles: [RoleEnum.PARTNER] },
      );

      await expect(
        bookingsService.partnerCancel(booking.id, {
          sub: partnerUser.id,
          roles: [RoleEnum.PARTNER],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        bookingsService.adminChangeStatus(
          booking.id,
          { status: BookingStatus.CANCELLED, reason: 'Admin attempt' },
          admin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('completes a confirmed booking after check-out and records history', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );
      await paymentsService.initiatePayment(
        booking.id,
        { payment_method: PaymentMethod.CASH },
        customer,
      );

      await bookingRepo.update(booking.id, {
        check_in_date: addDays(today, -3),
        check_out_date: addDays(today, -1),
      });

      expect(await bookingsService.completeBookingById(booking.id)).toBe(
        true,
      );

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.status).toBe(BookingStatus.COMPLETED);
      expect(stored.completed_at).not.toBeNull();

      const history = await historyRepo.find({
        where: { booking_id: booking.id },
      });
      expect(
        history.filter((row) => row.new_status === BookingStatus.COMPLETED),
      ).toHaveLength(1);

      // Repeated completion is a safe no-op.
      expect(await bookingsService.completeBookingById(booking.id)).toBe(
        false,
      );
    });
  });
});
