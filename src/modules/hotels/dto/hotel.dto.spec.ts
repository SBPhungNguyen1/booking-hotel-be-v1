import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { HotelStatus } from '../../../common/enums/hotel-status.enum.js';
import { CreateHotelDto } from './create-hotel.dto.js';
import { QueryAdminHotelDto } from './query-admin-hotel.dto.js';
import { QueryHotelDto } from './query-hotel.dto.js';
import { RejectHotelDto } from './reject-hotel.dto.js';
import { UpdateHotelAmenitiesDto } from './update-hotel-amenities.dto.js';
import { UpdateHotelDto } from './update-hotel.dto.js';

const validHotel = {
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
  latitude: 10.7769,
  longitude: 106.7009,
  check_in_time: '14:00',
  check_out_time: '12:00',
};

const propertyNames = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

describe('hotel DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(plainToInstance(CreateHotelDto, validHotel));

    expect(errors).toHaveLength(0);
  });

  it('requires name, slug, hotel_type, address, city and country', async () => {
    const errors = await validate(plainToInstance(CreateHotelDto, {}));

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining([
        'name',
        'slug',
        'hotel_type',
        'address',
        'city',
        'country',
      ]),
    );
  });

  it('rejects empty required strings', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelDto, {
        ...validHotel,
        name: '',
        slug: '',
        hotel_type: '',
        address: '',
        city: '',
        country: '',
      }),
    );

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining([
        'name',
        'slug',
        'hotel_type',
        'address',
        'city',
        'country',
      ]),
    );
  });

  it('rejects strings longer than the entity column limits', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelDto, {
        ...validHotel,
        name: 'a'.repeat(256),
        slug: 'a'.repeat(301),
        hotel_type: 'a'.repeat(51),
        address: 'a'.repeat(501),
        city: 'a'.repeat(151),
        country: 'a'.repeat(101),
      }),
    );

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining([
        'name',
        'slug',
        'hotel_type',
        'address',
        'city',
        'country',
      ]),
    );
  });

  it('enforces a star rating between 1 and 5', async () => {
    const tooLow = await validate(
      plainToInstance(CreateHotelDto, { ...validHotel, star_rating: 0 }),
    );
    const tooHigh = await validate(
      plainToInstance(CreateHotelDto, { ...validHotel, star_rating: 6 }),
    );
    const notInteger = await validate(
      plainToInstance(CreateHotelDto, { ...validHotel, star_rating: 3.5 }),
    );

    expect(propertyNames(tooLow)).toContain('star_rating');
    expect(propertyNames(tooHigh)).toContain('star_rating');
    expect(propertyNames(notInteger)).toContain('star_rating');
  });

  it('enforces latitude and longitude ranges', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelDto, {
        ...validHotel,
        latitude: 91,
        longitude: 181,
      }),
    );

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining(['latitude', 'longitude']),
    );
  });

  it('rejects invalid time values', async () => {
    const errors = await validate(
      plainToInstance(CreateHotelDto, {
        ...validHotel,
        check_in_time: '25:00',
        check_out_time: 'noon',
      }),
    );

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining(['check_in_time', 'check_out_time']),
    );
  });

  it('allows an empty update payload', async () => {
    const errors = await validate(plainToInstance(UpdateHotelDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('strips immutable fields from an update payload', async () => {
    const dto = plainToInstance(UpdateHotelDto, {
      name: 'New name',
      partner_id: 'attacker-supplied-partner',
      status: HotelStatus.APPROVED,
      approved_by_id: 'attacker-supplied-admin',
      approved_at: new Date('2020-01-01T00:00:00.000Z'),
      rejection_reason: 'attacker supplied',
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('partner_id');
    expect(dto).not.toHaveProperty('status');
    expect(dto).not.toHaveProperty('approved_by_id');
    expect(dto).not.toHaveProperty('approved_at');
    expect(dto).not.toHaveProperty('rejection_reason');
  });

  it('accepts public search, filter and sort parameters', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        keyword: 'sun',
        city: 'Ho Chi Minh City',
        district: 'District 1',
        hotel_type: 'HOTEL',
        star_rating: 4,
        amenity_ids: [
          '550e8400-e29b-41d4-a716-446655440000',
          '550e8400-e29b-41d4-a716-446655440001',
        ],
        sort_by: 'name',
        order: 'ASC',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('accepts include=images on list queries', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        include: 'images',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects an unsupported include value', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        include: 'amenities',
      }),
    );

    expect(propertyNames(errors)).toContain('include');
  });

  it('splits comma separated amenity_ids', async () => {
    const dto = plainToInstance(QueryHotelDto, {
      page: 1,
      limit: 10,
      amenity_ids:
        '550e8400-e29b-41d4-a716-446655440000,550e8400-e29b-41d4-a716-446655440001',
    });

    expect(dto.amenity_ids).toEqual([
      '550e8400-e29b-41d4-a716-446655440000',
      '550e8400-e29b-41d4-a716-446655440001',
    ]);
  });

  it('rejects a non-UUID amenity filter', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        amenity_ids: ['not-a-uuid'],
      }),
    );

    expect(propertyNames(errors)).toContain('amenity_ids');
  });

  it('rejects an invalid star rating filter and order', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        star_rating: 7,
        order: 'SIDEWAYS',
      }),
    );

    expect(propertyNames(errors)).toEqual(
      expect.arrayContaining(['star_rating', 'order']),
    );
  });

  it('rejects an unsupported sort field', async () => {
    const errors = await validate(
      plainToInstance(QueryHotelDto, {
        page: 1,
        limit: 10,
        sort_by: 'rejection_reason',
      }),
    );

    expect(propertyNames(errors)).toContain('sort_by');
  });

  it('accepts admin status and partner filters', async () => {
    const errors = await validate(
      plainToInstance(QueryAdminHotelDto, {
        page: 1,
        limit: 10,
        status: HotelStatus.PENDING_APPROVAL,
        partner_id: '550e8400-e29b-41d4-a716-446655440000',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects an invalid admin status', async () => {
    const errors = await validate(
      plainToInstance(QueryAdminHotelDto, {
        page: 1,
        limit: 10,
        status: 'UNKNOWN',
      }),
    );

    expect(propertyNames(errors)).toContain('status');
  });

  it('requires a non-empty rejection reason', async () => {
    const errors = await validate(
      plainToInstance(RejectHotelDto, { rejection_reason: '' }),
    );

    expect(propertyNames(errors)).toContain('rejection_reason');
  });

  it('accepts a valid amenity list', async () => {
    const errors = await validate(
      plainToInstance(UpdateHotelAmenitiesDto, {
        amenity_ids: ['550e8400-e29b-41d4-a716-446655440000'],
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('rejects duplicate amenity IDs', async () => {
    const errors = await validate(
      plainToInstance(UpdateHotelAmenitiesDto, {
        amenity_ids: [
          '550e8400-e29b-41d4-a716-446655440000',
          '550e8400-e29b-41d4-a716-446655440000',
        ],
      }),
    );

    expect(propertyNames(errors)).toContain('amenity_ids');
  });

  it('rejects non-UUID amenity IDs', async () => {
    const errors = await validate(
      plainToInstance(UpdateHotelAmenitiesDto, {
        amenity_ids: ['not-a-uuid'],
      }),
    );

    expect(propertyNames(errors)).toContain('amenity_ids');
  });
});
