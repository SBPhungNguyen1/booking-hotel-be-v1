import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateRoomDto } from './create-room.dto.js';
import { QueryPublicRoomDto } from './query-public-room.dto.js';
import { QueryRoomDto } from './query-room.dto.js';
import { UpdateRoomDto } from './update-room.dto.js';

const validRoom = {
  name: 'Deluxe Double Room',
  description: 'A spacious room with one double bed.',
  max_adults: 2,
  max_children: 1,
  bed_type: 'Double Bed',
  room_size: 32.5,
  total_rooms: 10,
  base_price: 1500000,
  currency: 'VND',
};

const invalidProperties = async (payload: Record<string, unknown>) => {
  const errors = await validate(plainToInstance(CreateRoomDto, payload));

  return errors.map((error) => error.property);
};

describe('room DTOs', () => {
  it('accepts a valid create payload', async () => {
    const errors = await validate(plainToInstance(CreateRoomDto, validRoom));

    expect(errors).toHaveLength(0);
  });

  it('requires name, max_adults, total_rooms and base_price', async () => {
    const errors = await validate(plainToInstance(CreateRoomDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining([
        'name',
        'max_adults',
        'total_rooms',
        'base_price',
      ]),
    );
  });

  it('rejects a name longer than 150 characters', async () => {
    expect(
      await invalidProperties({ ...validRoom, name: 'a'.repeat(151) }),
    ).toContain('name');
  });

  it('rejects zero or negative capacity values', async () => {
    expect(await invalidProperties({ ...validRoom, max_adults: 0 })).toContain(
      'max_adults',
    );
    expect(
      await invalidProperties({ ...validRoom, max_children: -1 }),
    ).toContain('max_children');
  });

  it('rejects a non-integer capacity', async () => {
    expect(
      await invalidProperties({ ...validRoom, max_adults: 2.5 }),
    ).toContain('max_adults');
  });

  it('rejects zero or negative total_rooms', async () => {
    expect(await invalidProperties({ ...validRoom, total_rooms: 0 })).toContain(
      'total_rooms',
    );
    expect(
      await invalidProperties({ ...validRoom, total_rooms: -5 }),
    ).toContain('total_rooms');
  });

  it('rejects a negative or zero base_price', async () => {
    expect(await invalidProperties({ ...validRoom, base_price: -1 })).toContain(
      'base_price',
    );
    expect(await invalidProperties({ ...validRoom, base_price: 0 })).toContain(
      'base_price',
    );
  });

  it('rejects a non-positive room_size', async () => {
    expect(await invalidProperties({ ...validRoom, room_size: 0 })).toContain(
      'room_size',
    );
  });

  it('rejects a currency that is not exactly 3 letters', async () => {
    expect(
      await invalidProperties({ ...validRoom, currency: 'VNDD' }),
    ).toContain('currency');
    expect(await invalidProperties({ ...validRoom, currency: 'V1' })).toContain(
      'currency',
    );
  });

  it('allows an empty UpdateRoomDto, matching the partial update', async () => {
    const errors = await validate(plainToInstance(UpdateRoomDto, {}));

    expect(errors).toHaveLength(0);
  });

  it('ignores immutable and ownership columns sent in an update body', async () => {
    const dto = plainToInstance(UpdateRoomDto, {
      name: 'Family Room',
      hotel_id: 'attacker-hotel',
      id: 'attacker-id',
      is_active: false,
      created_at: new Date('2020-01-01T00:00:00.000Z'),
      updated_at: new Date('2020-01-01T00:00:00.000Z'),
      deleted_at: new Date('2020-01-01T00:00:00.000Z'),
    });

    const errors = await validate(dto, { whitelist: true });

    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('hotel_id');
    expect(dto).not.toHaveProperty('id');
    expect(dto).not.toHaveProperty('is_active');
    expect(dto).not.toHaveProperty('created_at');
    expect(dto).not.toHaveProperty('updated_at');
    expect(dto).not.toHaveProperty('deleted_at');
  });

  it('accepts partner room filters and a whitelisted sort field', async () => {
    const errors = await validate(
      plainToInstance(QueryRoomDto, {
        page: 1,
        limit: 10,
        keyword: 'deluxe',
        is_active: 'false',
        sort_by: 'base_price',
        sort_order: 'ASC',
      }),
    );

    expect(errors).toHaveLength(0);
  });

  it('requires page and limit for listing', async () => {
    const errors = await validate(plainToInstance(QueryRoomDto, {}));

    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit']),
    );
  });

  it('rejects an unsupported partner sort field', async () => {
    const errors = await validate(
      plainToInstance(QueryRoomDto, {
        page: 1,
        limit: 10,
        sort_by: 'description',
      }),
    );

    expect(errors.map((error) => error.property)).toContain('sort_by');
  });

  it('accepts public capacity and bed type filters', async () => {
    const errors = await validate(
      plainToInstance(QueryPublicRoomDto, {
        page: 1,
        limit: 10,
        max_adults: 2,
        max_children: 1,
        bed_type: 'Double Bed',
        sort_by: 'room_size',
      }),
    );

    expect(errors).toHaveLength(0);
  });
});
