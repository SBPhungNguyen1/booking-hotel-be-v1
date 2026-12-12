// Integration tests for the booking workflow against a real PostgreSQL
// database. They use a dedicated database and are skipped when the configured
// PostgreSQL server is unreachable, so `npm test` still works without Docker.
import 'dotenv/config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import { DataSource } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import {
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/payment.enum.js';
import { RefundStatus } from '../../common/enums/refund.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  addMoney,
  formatMoney,
  multiplyMoney,
  parseMoneyToMinor,
} from '../../common/utils/money.util.js';
import { todayInTimeZone } from '../../common/utils/calendar-date.util.js';
import { BookingItemNightsService } from '../booking-item-nights/booking-item-nights.service.js';
import { BookingItemNightEntity } from '../booking-item-nights/entities/booking-item-night.entity.js';
import { BookingItemsService } from '../booking-items/booking-items.service.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { CancellationPoliciesService } from '../cancellation-policies/cancellation-policies.service.js';
import { CancellationPolicyEntity } from '../cancellation-policies/entities/cancellation-policy.entity.js';
import { CancellationPolicyRuleEntity } from '../cancellation-policy-rules/entities/cancellation-policy-rule.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { HotelsService } from '../hotels/hotels.service.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundEntity } from '../refunds/entities/refund.entity.js';
import { RefundsService } from '../refunds/refunds.service.js';
import { ReviewEntity } from '../reviews/entities/review.entity.js';
import { ReviewsService } from '../reviews/reviews.service.js';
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
  CancellationPolicyEntity,
  CancellationPolicyRuleEntity,
  CategoryEntity,
  HotelImageEntity,
  HotelEntity,
  PartnerEntity,
  PaymentEntity,
  RefundEntity,
  ReviewEntity,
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
    console.error(
      '[booking integration] PostgreSQL admin connection failed',
      error,
    );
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
          : key === 'ENABLE_CRON'
            ? 'true'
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
  const reviewRepo = db.getRepository(ReviewEntity);
  const policyRepo = db.getRepository(CancellationPolicyEntity);
  const policyRuleRepo = db.getRepository(CancellationPolicyRuleEntity);
  const refundRepo = db.getRepository(RefundEntity);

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
  const providerRegistry = new PaymentProviderRegistry(
    new CashProvider(i18n as unknown as I18nService),
    new StripeProvider(
      {
        get: (key: string) => (key === 'STRIPE_ENABLED' ? 'false' : undefined),
      } as unknown as ConfigService,
      i18n as unknown as I18nService,
    ),
    new MomoProvider(
      {
        get: (key: string) => (key === 'MOMO_ENABLED' ? 'false' : undefined),
      } as unknown as ConfigService,
      i18n as unknown as I18nService,
    ),
    i18n as unknown as I18nService,
  );
  const cancellationPoliciesService = new CancellationPoliciesService(
    policyRepo,
    policyRuleRepo,
    i18n as unknown as I18nService,
  );
  const refundsService = new RefundsService(
    refundRepo,
    paymentRepo,
    bookingRepo,
    itemRepo,
    partnerRepo,
    providerRegistry,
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
    itemRepo,
    cancellationPoliciesService,
    refundsService,
  );
  const paymentsService = new PaymentsService(
    paymentRepo,
    bookingRepo,
    bookingsService,
    i18n as unknown as I18nService,
    providerRegistry,
    partnerRepo,
    refundsService,
  );
  const reviewsService = new ReviewsService(
    reviewRepo,
    bookingRepo,
    hotelRepo,
    partnerRepo,
    config as unknown as ConfigService,
    i18n as unknown as I18nService,
  );
  const hotelsService = new HotelsService(
    hotelRepo,
    partnerRepo,
    db.getRepository(AmenityEntity),
    db.getRepository(HotelImageEntity),
    reviewsService,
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

  // Every booking snapshots one active global policy. The 100% catch-all rule
  // keeps cancellation refunds in these tests deterministic regardless of how
  // many hours remain until check-in; rule selection itself is covered by the
  // cancellation policy unit tests.
  async function seedActivePolicy(): Promise<CancellationPolicyEntity> {
    const policy = await policyRepo.save(
      policyRepo.create({
        name: 'Integration cancellation policy',
        description: 'Full refund until check-in',
        is_active: true,
      }),
    );

    await policyRuleRepo.save(
      policyRuleRepo.create({
        policy_id: policy.id,
        hours_before_checkin: 0,
        refund_percentage: 100,
        display_order: 0,
      }),
    );

    return policy;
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

  // Creates a paid (CONFIRMED) booking, backdates the stay and completes it, so
  // it is eligible for a review. Inventory for checkIn/checkOut must be seeded
  // by the caller first.
  async function seedCompletedBooking(
    hotelId: string,
    roomId: string,
  ): Promise<BookingEntity> {
    const booking = await bookingsService.create(
      makeDto(hotelId, roomId) as never,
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
    await bookingsService.completeBookingById(booking.id);

    return bookingRepo.findOneByOrFail({ id: booking.id });
  }

  beforeAll(async () => {
    customer.sub = (await seedUser('customer@example.com')).id;
    otherCustomer.sub = (await seedUser('other@example.com')).id;
    admin.sub = (await seedUser('admin@example.com')).id;
  });

  beforeEach(async () => {
    await db.query(
      `TRUNCATE TABLE
        "refunds",
        "cancellation_policy_rules",
        "cancellation_policies",
        "reviews",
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
    await seedActivePolicy();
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

    it('keeps an existing booking when the room type becomes inactive', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      await roomRepo.update(room.id, { is_active: false });

      expect(
        await bookingRepo.findOneBy({ id: booking.id }),
      ).not.toBeNull();

      await expect(
        bookingsService.create(
          makeDto(hotel.id, room.id) as never,
          otherCustomer,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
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

    it('never lets concurrent requests overbook the last room', async () => {
      const { hotel, room } = await seedHotelAndRoom();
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

  describe('cancellation policy and refunds', () => {
    it('snapshots the active policy and never changes an existing booking', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      const original = await policyRepo.findOneOrFail({
        where: { is_active: true },
        relations: { rules: true },
      });
      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customer,
      );

      expect(booking.cancellation_policy_id).toBe(original.id);
      expect(booking.cancellation_policy_snapshot).toMatchObject({
        policyId: original.id,
        rules: [
          {
            hoursBeforeCheckin: 0,
            refundPercentage: '100.00',
          },
        ],
      });

      const replacement = await cancellationPoliciesService.create({
        name: 'Replacement policy',
        description: null,
        is_active: true,
        rules: [
          {
            hours_before_checkin: 0,
            refund_percentage: 0,
            display_order: 0,
          },
        ],
      });

      const stored = await bookingRepo.findOneByOrFail({ id: booking.id });
      expect(stored.cancellation_policy_id).toBe(original.id);
      expect(stored.cancellation_policy_snapshot).toMatchObject({
        policyId: original.id,
        rules: [{ refundPercentage: '100.00' }],
      });

      const second = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        otherCustomer,
      );
      expect(second.cancellation_policy_id).toBe(replacement.id);
      expect(second.cancellation_policy_snapshot).toMatchObject({
        policyId: replacement.id,
        rules: [{ refundPercentage: '0.00' }],
      });
    });

    it('rejects a booking when no cancellation policy is active', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));
      await policyRepo.update({ is_active: true }, { is_active: false });

      await expect(
        bookingsService.create(makeDto(hotel.id, room.id) as never, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(await bookingRepo.count()).toBe(0);
      expect(await itemRepo.count()).toBe(0);
    });

    it('creates a pending CASH refund that an admin confirms exactly once', async () => {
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
      await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        admin,
      );

      const cancelled = await bookingsService.cancel(booking.id, customer);
      expect(cancelled.status).toBe(BookingStatus.CANCELLED);
      expect(cancelled.cancellation_reason).toBe(
        'Booking cancelled by customer',
      );
      expect(cancelled.refundable_amount).toBe(booking.total_amount);
      expect(cancelled.cancellation_fee).toBe('0.00');

      const refunds = await refundRepo.find({
        where: { payment_id: initiated.payment_id },
      });
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        status: RefundStatus.PENDING,
        amount: booking.total_amount,
        provider_refund_id: null,
      });

      // The captured payment stays SUCCESS until the manual payout is
      // recorded; the refund lifecycle is independent from the booking.
      expect(
        (await paymentRepo.findOneByOrFail({ id: initiated.payment_id }))
          .status,
      ).toBe(PaymentStatus.SUCCESS);

      const confirmed = await refundsService.confirmManualRefund(
        refunds[0].id,
        admin,
        'CASH-REF-1',
      );
      expect(confirmed.status).toBe(RefundStatus.SUCCEEDED);
      expect(confirmed.processed_by_id).toBe(admin.sub);
      expect(confirmed.processed_at).toBeInstanceOf(Date);
      expect(confirmed.provider_refund_id).toBe('CASH-REF-1');

      // Payment and refund lifecycles stay independent: confirming the
      // refund must not rewrite the payment status.
      expect(
        (await paymentRepo.findOneByOrFail({ id: initiated.payment_id }))
          .status,
      ).toBe(PaymentStatus.SUCCESS);

      const repeated = await refundsService.confirmManualRefund(
        refunds[0].id,
        admin,
      );
      expect(repeated.status).toBe(RefundStatus.SUCCEEDED);
      expect(await refundRepo.count()).toBe(1);
    });

    it('calculates the refund and the fee from the booking policy snapshot', async () => {
      const { hotel, room } = await seedHotelAndRoom();
      await seedInventory(room.id, checkIn);
      await seedInventory(room.id, addDays(checkIn, 1));

      await cancellationPoliciesService.create({
        name: 'Half refund policy',
        is_active: true,
        rules: [
          {
            hours_before_checkin: 0,
            refund_percentage: 50,
            display_order: 0,
          },
        ],
      });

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
        admin,
      );

      const cancelled = await bookingsService.cancel(booking.id, customer);
      const expectedRefund = formatMoney(
        parseMoneyToMinor(booking.total_amount) / 2n,
      );

      expect(cancelled.refundable_amount).toBe(expectedRefund);
      expect(cancelled.cancellation_fee).toBe(cancelled.refundable_amount);

      const refund = await refundRepo.findOneOrFail({
        where: { payment_id: initiated.payment_id },
      });
      expect(refund.amount).toBe(cancelled.refundable_amount);
    });

    it('hides another customer refund and lets an admin read it', async () => {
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
      await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        admin,
      );
      await bookingsService.cancel(booking.id, customer);

      const refund = await refundRepo.findOneOrFail({
        where: { payment_id: initiated.payment_id },
      });

      await expect(
        refundsService.findOne(refund.id, otherCustomer),
      ).rejects.toBeInstanceOf(NotFoundException);

      const visible = await refundsService.findOne(refund.id, admin);
      expect(visible.booking_id).toBe(booking.id);
    });

    it('refuses a customer after check-in while an admin may cancel operationally', async () => {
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
      await paymentsService.confirmCashCollection(
        booking.id,
        initiated.payment_id,
        admin,
      );
      await bookingRepo.update(booking.id, {
        check_in_date: addDays(today, -1),
        check_out_date: addDays(today, 1),
      });

      await expect(
        bookingsService.cancel(booking.id, customer),
      ).rejects.toBeInstanceOf(BadRequestException);

      const cancelled = await bookingsService.adminChangeStatus(
        booking.id,
        { status: BookingStatus.CANCELLED, reason: 'Operational override' },
        admin,
      );
      expect(cancelled.status).toBe(BookingStatus.CANCELLED);
      expect(cancelled.refundable_amount).toBe(booking.total_amount);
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
        items: [{ room_type_id: room.id, quantity: 1, adults: 2, children: 0 }],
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

      const outsiderUser = await seedUser(`outsider-${Date.now()}@example.com`);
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

    it('lets a partner cancel a paid booking and records a refund', async () => {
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

      const cancelled = await bookingsService.partnerCancel(booking.id, {
        sub: partnerUser.id,
        roles: [RoleEnum.PARTNER],
      });

      expect(cancelled.status).toBe(BookingStatus.CANCELLED);
      expect(cancelled.refundable_amount).toBe(booking.total_amount);

      const refunds = await refundRepo.find({
        where: { payment_id: initiated.payment_id },
      });
      expect(refunds).toHaveLength(1);
      expect(refunds[0]).toMatchObject({
        status: RefundStatus.PENDING,
        amount: booking.total_amount,
      });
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

      expect(await bookingsService.completeBookingById(booking.id)).toBe(true);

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
      expect(await bookingsService.completeBookingById(booking.id)).toBe(false);
    });
  });

  describe('reviews (cross-module integration)', () => {
    const customerRequester = () => ({
      sub: customer.sub,
      roles: [RoleEnum.CUSTOMER],
    });
    const otherCustomerRequester = () => ({
      sub: otherCustomer.sub,
      roles: [RoleEnum.CUSTOMER],
    });
    const adminRequester = () => ({
      sub: admin.sub,
      roles: [RoleEnum.ADMIN],
    });

    async function seedRentedHotel(): Promise<{
      hotel: HotelEntity;
      room: RoomEntity;
      partnerUser: UserEntity;
    }> {
      const seeded = await seedHotelAndRoom();
      await seedInventory(seeded.room.id, checkIn);
      await seedInventory(seeded.room.id, addDays(checkIn, 1));

      return seeded;
    }

    it('creates a review from a completed booking and derives customer and hotel', async () => {
      const { hotel, room } = await seedRentedHotel();
      const booking = await seedCompletedBooking(hotel.id, room.id);

      const review = await reviewsService.create(
        {
          booking_id: booking.id,
          rating: 5,
          comment: '  Excellent stay.  ',
        },
        customerRequester(),
      );

      expect(review.booking_id).toBe(booking.id);
      expect(review.customer_id).toBe(customer.sub);
      expect(review.hotel_id).toBe(hotel.id);
      expect(review.comment).toBe('Excellent stay.');

      const stored = await reviewRepo.findOneByOrFail({ id: review.id });
      expect(stored).toMatchObject({
        booking_id: booking.id,
        customer_id: customer.sub,
        hotel_id: hotel.id,
        rating: 5,
      });
    });

    it('allows a review only after the completion cron completes a past booking', async () => {
      const { hotel, room } = await seedRentedHotel();
      const created = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customerRequester(),
      );

      await paymentsService.initiatePayment(
        created.id,
        { payment_method: PaymentMethod.CASH },
        customerRequester(),
      );
      await bookingRepo.update(created.id, {
        check_in_date: addDays(today, -3),
        check_out_date: addDays(today, -1),
      });

      // Still CONFIRMED: the review is rejected before the scheduler runs.
      await expect(
        reviewsService.create(
          { booking_id: created.id, rating: 4 },
          customerRequester(),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await bookingsService.completePastBookings();

      const stored = await bookingRepo.findOneByOrFail({ id: created.id });
      expect(stored.status).toBe(BookingStatus.COMPLETED);

      const review = await reviewsService.create(
        { booking_id: created.id, rating: 4 },
        customerRequester(),
      );
      expect(review.hotel_id).toBe(hotel.id);
    });

    it('rejects a COMPLETED booking whose check-out date is still in the future', async () => {
      const { hotel, room } = await seedRentedHotel();
      const booking = await bookingsService.create(
        makeDto(hotel.id, room.id) as never,
        customerRequester(),
      );

      await bookingRepo.update(booking.id, {
        status: BookingStatus.COMPLETED,
        completed_at: new Date(),
        check_out_date: addDays(today, 2),
      });

      await expect(
        reviewsService.create(
          { booking_id: booking.id, rating: 5 },
          customerRequester(),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(
        await reviewRepo.count({ where: { booking_id: booking.id } }),
      ).toBe(0);
    });

    it("hides another customer's booking and review", async () => {
      const { hotel, room } = await seedRentedHotel();
      const booking = await seedCompletedBooking(hotel.id, room.id);

      await expect(
        reviewsService.create(
          { booking_id: booking.id, rating: 5 },
          otherCustomerRequester(),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      const review = await reviewsService.create(
        { booking_id: booking.id, rating: 5 },
        customerRequester(),
      );

      await expect(
        reviewsService.findOne(review.id, otherCustomerRequester()),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        reviewsService.update(
          review.id,
          { rating: 1 },
          otherCustomerRequester(),
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        reviewsService.remove(review.id, otherCustomerRequester()),
      ).rejects.toBeInstanceOf(NotFoundException);

      const stored = await reviewRepo.findOneByOrFail({ id: review.id });
      expect(stored.rating).toBe(5);
      expect(stored.deleted_at).toBeNull();
    });

    it('recalculates public aggregates after a customer soft deletes a review', async () => {
      const { hotel, room } = await seedRentedHotel();
      const firstBooking = await seedCompletedBooking(hotel.id, room.id);
      const secondBooking = await seedCompletedBooking(hotel.id, room.id);

      const first = await reviewsService.create(
        { booking_id: firstBooking.id, rating: 5 },
        customerRequester(),
      );
      await reviewsService.create(
        { booking_id: secondBooking.id, rating: 3 },
        customerRequester(),
      );

      const before = await reviewsService.getHotelSummary(hotel.id);
      expect(before).toMatchObject({
        average_rating: 4,
        total_reviews: 2,
        rating_distribution: { '1': 0, '2': 0, '3': 1, '4': 0, '5': 1 },
      });
      expect(
        (
          await reviewsService.findPublicByHotel(hotel.id, {
            page: 1,
            limit: 10,
          } as never)
        ).meta.total,
      ).toBe(2);
      expect(
        (await hotelsService.findPublicOne(hotel.slug)).average_rating,
      ).toBe(4);

      await reviewsService.remove(first.id, customerRequester());

      const after = await reviewsService.getHotelSummary(hotel.id);
      expect(after).toMatchObject({
        average_rating: 3,
        total_reviews: 1,
        rating_distribution: { '1': 0, '2': 0, '3': 1, '4': 0, '5': 0 },
      });
      expect(
        (
          await reviewsService.findPublicByHotel(hotel.id, {
            page: 1,
            limit: 10,
          } as never)
        ).meta.total,
      ).toBe(1);

      const hotelDetail = await hotelsService.findPublicOne(hotel.slug);
      expect(hotelDetail.total_reviews).toBe(1);
      expect(hotelDetail.average_rating).toBe(3);

      // The unique booking_id index still points at the soft-deleted row, so
      // the same booking cannot be reviewed twice.
      await expect(
        reviewsService.create(
          { booking_id: firstBooking.id, rating: 2 },
          customerRequester(),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('scopes partner listings and replies to owned hotels without changing ratings', async () => {
      const owned = await seedRentedHotel();
      const other = await seedRentedHotel();
      const ownedBooking = await seedCompletedBooking(
        owned.hotel.id,
        owned.room.id,
      );
      const otherBooking = await seedCompletedBooking(
        other.hotel.id,
        other.room.id,
      );

      const ownedReview = await reviewsService.create(
        { booking_id: ownedBooking.id, rating: 4 },
        customerRequester(),
      );
      await reviewsService.create(
        { booking_id: otherBooking.id, rating: 2 },
        customerRequester(),
      );

      const owner = {
        sub: owned.partnerUser.id,
        roles: [RoleEnum.PARTNER],
      };
      const outsider = {
        sub: other.partnerUser.id,
        roles: [RoleEnum.PARTNER],
      };

      const list = await reviewsService.findPartnerByHotel(
        owned.hotel.id,
        { page: 1, limit: 10 } as never,
        owner,
      );
      expect(list.meta.total).toBe(1);
      expect(list.items[0].id).toBe(ownedReview.id);

      await expect(
        reviewsService.findPartnerByHotel(
          owned.hotel.id,
          { page: 1, limit: 10 } as never,
          outsider,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        reviewsService.reply(
          ownedReview.id,
          { partner_reply: 'Thanks' },
          outsider,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      const replied = await reviewsService.reply(
        ownedReview.id,
        { partner_reply: '  Thank you  ' },
        owner,
      );
      expect(replied.partner_reply).toBe('Thank you');

      const summary = await reviewsService.getHotelSummary(owned.hotel.id);
      expect(summary.average_rating).toBe(4);
      expect(summary.total_reviews).toBe(1);
    });

    it('removes an admin-moderated review from public results and aggregates', async () => {
      const { hotel, room } = await seedRentedHotel();
      const firstBooking = await seedCompletedBooking(hotel.id, room.id);
      const secondBooking = await seedCompletedBooking(hotel.id, room.id);

      const moderated = await reviewsService.create(
        { booking_id: firstBooking.id, rating: 5 },
        customerRequester(),
      );
      await reviewsService.create(
        { booking_id: secondBooking.id, rating: 2 },
        customerRequester(),
      );

      await reviewsService.adminRemove(moderated.id, adminRequester());

      expect(
        (
          await reviewsService.adminFindAll(
            { page: 1, limit: 10 } as never,
            adminRequester(),
          )
        ).meta.total,
      ).toBe(1);
      await expect(
        reviewsService.adminFindOne(moderated.id, adminRequester()),
      ).rejects.toBeInstanceOf(NotFoundException);

      const publicList = await reviewsService.findPublicByHotel(hotel.id, {
        page: 1,
        limit: 10,
      } as never);
      expect(publicList.meta.total).toBe(1);
      expect(publicList.items[0].rating).toBe(2);

      const summary = await reviewsService.getHotelSummary(hotel.id);
      expect(summary.average_rating).toBe(2);
      expect(summary.total_reviews).toBe(1);
    });

    it('enforces the unique booking_id constraint in the database', async () => {
      const { hotel, room } = await seedRentedHotel();
      const booking = await seedCompletedBooking(hotel.id, room.id);

      await reviewsService.create(
        { booking_id: booking.id, rating: 4 },
        customerRequester(),
      );

      const duplicate = reviewRepo.create({
        booking_id: booking.id,
        customer_id: customer.sub,
        hotel_id: hotel.id,
        rating: 1,
        comment: null,
        partner_reply: null,
        replied_at: null,
      });

      await expect(reviewRepo.save(duplicate)).rejects.toMatchObject({
        driverError: { code: '23505' },
      });
      expect(
        await reviewRepo.count({ where: { booking_id: booking.id } }),
      ).toBe(1);
    });

    it('adds rating summaries to paginated public hotel listings and empty hotels', async () => {
      const reviewed = await seedRentedHotel();
      const empty = await seedRentedHotel();
      const booking = await seedCompletedBooking(
        reviewed.hotel.id,
        reviewed.room.id,
      );

      await reviewsService.create(
        { booking_id: booking.id, rating: 4 },
        customerRequester(),
      );

      const firstPage = await hotelsService.findPublicAll({
        page: 1,
        limit: 1,
      } as never);
      expect(firstPage.meta.total).toBe(2);
      expect(firstPage.meta.total_pages).toBe(2);
      expect(firstPage.items).toHaveLength(1);

      const all = await hotelsService.findPublicAll({
        page: 1,
        limit: 10,
      } as never);
      const reviewedView = all.items.find(
        (item) => item.id === reviewed.hotel.id,
      );
      const emptyView = all.items.find((item) => item.id === empty.hotel.id);

      expect(reviewedView).toMatchObject({
        average_rating: 4,
        total_reviews: 1,
      });
      expect(emptyView).toMatchObject({
        average_rating: 0,
        total_reviews: 0,
      });
    });
  });
});
