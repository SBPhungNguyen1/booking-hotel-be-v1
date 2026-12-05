// Focused integration tests for hotel image visibility against a real
// PostgreSQL database. They use a dedicated database and are skipped when the
// configured PostgreSQL server is unreachable, so `npm test` still works
// without Docker.
import 'dotenv/config';
import { NotFoundException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import { DataSource } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { HotelImageEntity } from './entities/hotel-image.entity.js';
import { HotelImagesService } from './hotel-images.service.js';

import { AmenityEntity } from '../amenities/entities/amenity.entity.js';
import { UserTokenEntity } from '../auth/entities/auth.entity.js';
import { OAuthAccountEntity } from '../auth/entities/oauth-account.entity.js';
import { CategoryEntity } from '../categories/entities/category.entity.js';
import { RoleEntity } from '../roles/entities/role.entity.js';
import { RoomImageEntity } from '../room-images/entities/room-image.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { ReviewEntity } from '../reviews/entities/review.entity.js';
import { BookingItemNightEntity } from '../booking-item-nights/entities/booking-item-night.entity.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingStatusHistoryEntity } from '../bookings/entities/booking-status-history.entity.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';

const TEST_DATABASE = 'booking_hotel_images_test_db';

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
    const existing = (await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DATABASE],
    )) as unknown[];

    if (existing.length === 0) {
      await admin.query(`CREATE DATABASE "${TEST_DATABASE}"`);
    }
  } catch (error) {
    console.error(
      '[hotel images integration] PostgreSQL admin connection failed',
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
    console.error('[hotel images integration] test DataSource failed', error);
    return null;
  }

  return dataSource;
}

const dataSource = await prepareDataSource();
const describeDatabase = dataSource ? describe : describe.skip;

describeDatabase('Hotel images access control (PostgreSQL integration)', () => {
  const db = dataSource;

  if (!db) {
    return;
  }

  const userRepo = db.getRepository(UserEntity);
  const partnerRepo = db.getRepository(PartnerEntity);
  const hotelRepo = db.getRepository(HotelEntity);
  const imageRepo = db.getRepository(HotelImageEntity);

  const i18n = {
    t: (key: string) => key,
  };

  const service = new HotelImagesService(
    imageRepo,
    hotelRepo,
    partnerRepo,
    i18n as unknown as I18nService,
  );

  let sequence = 0;

  async function seedPartner(): Promise<{
    user: UserEntity;
    partner: PartnerEntity;
  }> {
    const user = await userRepo.save(
      userRepo.create({
        email: `hotel-images-partner-${Date.now()}-${sequence++}@example.com`,
        password_hash: 'not-used',
        full_name: 'Hotel Images Partner',
        is_email_verified: true,
        is_active: true,
      }),
    );
    const partner = await partnerRepo.save(
      partnerRepo.create({
        user_id: user.id,
        business_name: 'Hotel Images Partner',
      }),
    );

    return { user, partner };
  }

  async function seedHotel(
    partnerId: string,
    status: HotelStatus,
  ): Promise<HotelEntity> {
    return hotelRepo.save(
      hotelRepo.create({
        partner_id: partnerId,
        name: 'Hotel Images Hotel',
        slug: `hotel-images-${Date.now()}-${sequence++}`,
        hotel_type: 'HOTEL',
        address: '1 Image Street',
        city: 'Ho Chi Minh City',
        country: 'VN',
        status,
      }),
    );
  }

  async function seedImage(
    hotelId: string,
    displayOrder: number,
  ): Promise<HotelImageEntity> {
    return imageRepo.save(
      imageRepo.create({
        hotel_id: hotelId,
        image_url: `https://example.com/hotel-image-${sequence++}.jpg`,
        is_thumbnail: false,
        display_order: displayOrder,
      }),
    );
  }

  beforeEach(async () => {
    await db.query(
      `TRUNCATE TABLE
        "hotel_images",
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
  });

  afterAll(async () => {
    await db.destroy();
  });

  it('excludes soft-deleted images from anonymous listings', async () => {
    const { partner } = await seedPartner();
    const hotel = await seedHotel(partner.id, HotelStatus.APPROVED);
    const first = await seedImage(hotel.id, 0);
    const second = await seedImage(hotel.id, 1);
    const deleted = await seedImage(hotel.id, 2);

    await imageRepo.softDelete(deleted.id);

    const images = await service.findAll(hotel.id);

    expect(images.map((image) => image.id)).toEqual([first.id, second.id]);
  });

  it('only exposes approved hotels to anonymous and customer callers', async () => {
    const { user, partner } = await seedPartner();
    const approved = await seedHotel(partner.id, HotelStatus.APPROVED);
    const draft = await seedHotel(partner.id, HotelStatus.DRAFT);

    await expect(service.findAll(approved.id)).resolves.toEqual([]);
    await expect(service.findAll(draft.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    const customer = { sub: user.id, roles: [RoleEnum.CUSTOMER] };
    await expect(service.findAll(approved.id, customer)).resolves.toEqual([]);
    await expect(service.findAll(draft.id, customer)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lets a partner read their own hotel in any status but not another partner private hotel', async () => {
    const owner = await seedPartner();
    const outsider = await seedPartner();
    const draft = await seedHotel(owner.partner.id, HotelStatus.DRAFT);
    const rejected = await seedHotel(owner.partner.id, HotelStatus.REJECTED);
    const pending = await seedHotel(
      owner.partner.id,
      HotelStatus.PENDING_APPROVAL,
    );
    const suspended = await seedHotel(owner.partner.id, HotelStatus.SUSPENDED);
    const otherDraft = await seedHotel(outsider.partner.id, HotelStatus.DRAFT);

    await seedImage(draft.id, 0);
    await seedImage(rejected.id, 0);
    await seedImage(pending.id, 0);
    await seedImage(suspended.id, 0);
    await seedImage(otherDraft.id, 0);

    const ownerRequester = {
      sub: owner.user.id,
      roles: [RoleEnum.PARTNER],
    };
    const outsiderRequester = {
      sub: outsider.user.id,
      roles: [RoleEnum.PARTNER],
    };

    await expect(
      service.findAll(draft.id, ownerRequester),
    ).resolves.toHaveLength(1);
    await expect(
      service.findAll(rejected.id, ownerRequester),
    ).resolves.toHaveLength(1);
    await expect(
      service.findAll(pending.id, ownerRequester),
    ).resolves.toHaveLength(1);
    await expect(
      service.findAll(suspended.id, ownerRequester),
    ).resolves.toHaveLength(1);
    await expect(
      service.findAll(otherDraft.id, outsiderRequester),
    ).resolves.toHaveLength(1);
    await expect(
      service.findAll(draft.id, outsiderRequester),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.findAll(otherDraft.id, ownerRequester),
    ).rejects.toBeInstanceOf(NotFoundException);

    const admin = { sub: outsider.user.id, roles: [RoleEnum.ADMIN] };
    await expect(service.findAll(draft.id, admin)).resolves.toHaveLength(1);
  });
});
