import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { BulkCreateRoomInventoryDto } from './bulk-create-room-inventory.dto.js';
import { CreateRoomInventoryDto } from './create-room-inventory.dto.js';
import { QueryPublicAvailabilityDto } from './query-public-availability.dto.js';
import { QueryRoomInventoriesDto } from './query-room-inventories.dto.js';
import { UpdateRoomInventoryDto } from './update-room-inventory.dto.js';

const propertyNames = (errors: Awaited<ReturnType<typeof validate>>) =>
  errors.map((error) => error.property);

const validCreate = {
  date: '2026-12-10',
  total_rooms: 10,
  price_per_night: '1500000.00',
};

describe('room inventory DTOs', () => {
  describe('CreateRoomInventoryDto', () => {
    it('accepts a valid payload with defaults omitted', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, validCreate),
      );

      expect(errors).toHaveLength(0);
    });

    it('accepts reserved_rooms 0 and a boolean is_closed', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          reserved_rooms: 0,
          is_closed: true,
        }),
      );

      expect(errors).toHaveLength(0);
    });

    it('rejects a non-zero reserved_rooms sent by a partner', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          reserved_rooms: 1,
        }),
      );

      expect(propertyNames(errors)).toContain('reserved_rooms');
    });

    it.each([
      '2026-2-10',
      '2026-02-30',
      '2026-13-01',
      '2026-00-10',
      '2026-12-32',
      'not-a-date',
      '2026-12-10T00:00:00Z',
    ])('rejects the date %s', async (date) => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, { ...validCreate, date }),
      );

      expect(propertyNames(errors)).toContain('date');
    });

    it('requires a date', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          total_rooms: 10,
          price_per_night: '1500000.00',
        }),
      );

      expect(propertyNames(errors)).toContain('date');
    });

    it('accepts a leap day', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          date: '2028-02-29',
        }),
      );

      expect(errors).toHaveLength(0);
    });

    it.each([-1, 1.5])('rejects the total_rooms value %s', async (total_rooms) => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          total_rooms,
        }),
      );

      expect(propertyNames(errors)).toContain('total_rooms');
    });

    it.each([
      -1,
      1.5,
      '-1',
      '1.234',
      'abc',
      '1e3',
      '.50',
      '5.',
      '01500',
      1500000,
    ])('rejects the price_per_night value %s', async (price_per_night) => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          price_per_night,
        }),
      );

      expect(propertyNames(errors)).toContain('price_per_night');
    });

    it.each(['0', '0.00', '0.5', '1500000.00', '9999999999.99'])(
      'accepts the decimal price string %s',
      async (price_per_night) => {
        const errors = await validate(
          plainToInstance(CreateRoomInventoryDto, {
            ...validCreate,
            price_per_night,
          }),
        );

        expect(errors).toHaveLength(0);
      },
    );

    it('rejects a non-boolean is_closed', async () => {
      const errors = await validate(
        plainToInstance(CreateRoomInventoryDto, {
          ...validCreate,
          is_closed: 'yes',
        }),
      );

      expect(propertyNames(errors)).toContain('is_closed');
    });
  });

  describe('BulkCreateRoomInventoryDto', () => {
    const validBulk = {
      start_date: '2026-12-10',
      end_date: '2026-12-20',
      total_rooms: 10,
      price_per_night: '1500000.00',
    };

    it('accepts a valid inclusive range payload', async () => {
      const errors = await validate(
        plainToInstance(BulkCreateRoomInventoryDto, validBulk),
      );

      expect(errors).toHaveLength(0);
    });

    it('requires both range bounds', async () => {
      const errors = await validate(
        plainToInstance(BulkCreateRoomInventoryDto, {
          total_rooms: 10,
          price_per_night: '1500000.00',
        }),
      );

      expect(propertyNames(errors)).toEqual(
        expect.arrayContaining(['start_date', 'end_date']),
      );
    });

    it.each(['2026-02-30', '2026-2-10', 'not-a-date'])(
      'rejects the range bound %s',
      async (date) => {
        const startErrors = await validate(
          plainToInstance(BulkCreateRoomInventoryDto, {
            ...validBulk,
            start_date: date,
          }),
        );
        const endErrors = await validate(
          plainToInstance(BulkCreateRoomInventoryDto, {
            ...validBulk,
            end_date: date,
          }),
        );

        expect(propertyNames(startErrors)).toContain('start_date');
        expect(propertyNames(endErrors)).toContain('end_date');
      },
    );

    it('does not accept reserved_rooms or a client room_type_id', async () => {
      const dto = plainToInstance(BulkCreateRoomInventoryDto, {
        ...validBulk,
        reserved_rooms: 2,
        room_type_id: 'attacker-room',
      });

      const errors = await validate(dto, { whitelist: true });

      expect(errors).toHaveLength(0);
      expect(dto).not.toHaveProperty('reserved_rooms');
      expect(dto).not.toHaveProperty('room_type_id');
    });
  });

  describe('UpdateRoomInventoryDto', () => {
    it('accepts an empty partial update', async () => {
      const errors = await validate(
        plainToInstance(UpdateRoomInventoryDto, {}),
      );

      expect(errors).toHaveLength(0);
    });

    it('accepts total_rooms, price and is_closed', async () => {
      const errors = await validate(
        plainToInstance(UpdateRoomInventoryDto, {
          total_rooms: 8,
          price_per_night: '1700000.00',
          is_closed: true,
        }),
      );

      expect(errors).toHaveLength(0);
    });

    it('strips reserved_rooms, date and room_type_id from updates', async () => {
      const dto = plainToInstance(UpdateRoomInventoryDto, {
        total_rooms: 8,
        reserved_rooms: 5,
        date: '2026-12-11',
        room_type_id: 'another-room',
      });

      const errors = await validate(dto, { whitelist: true });

      expect(errors).toHaveLength(0);
      expect(dto).not.toHaveProperty('reserved_rooms');
      expect(dto).not.toHaveProperty('date');
      expect(dto).not.toHaveProperty('room_type_id');
    });

    it('rejects an invalid price or total_rooms', async () => {
      const errors = await validate(
        plainToInstance(UpdateRoomInventoryDto, {
          total_rooms: -1,
          price_per_night: '-5.00',
        }),
      );

      expect(propertyNames(errors)).toEqual(
        expect.arrayContaining(['total_rooms', 'price_per_night']),
      );
    });
  });

  describe('QueryRoomInventoriesDto', () => {
    it('accepts an empty query', async () => {
      const errors = await validate(
        plainToInstance(QueryRoomInventoriesDto, {}),
      );

      expect(errors).toHaveLength(0);
    });

    it('accepts valid bounds and rejects invalid ones', async () => {
      const valid = await validate(
        plainToInstance(QueryRoomInventoriesDto, {
          start_date: '2026-12-10',
          end_date: '2026-12-20',
        }),
      );
      const invalid = await validate(
        plainToInstance(QueryRoomInventoriesDto, {
          start_date: '2026-02-30',
        }),
      );

      expect(valid).toHaveLength(0);
      expect(propertyNames(invalid)).toContain('start_date');
    });
  });

  describe('QueryPublicAvailabilityDto', () => {
    it('requires both bounds', async () => {
      const errors = await validate(
        plainToInstance(QueryPublicAvailabilityDto, {}),
      );

      expect(propertyNames(errors)).toEqual(
        expect.arrayContaining(['start_date', 'end_date']),
      );
    });

    it('accepts a valid range', async () => {
      const errors = await validate(
        plainToInstance(QueryPublicAvailabilityDto, {
          start_date: '2026-12-10',
          end_date: '2026-12-20',
        }),
      );

      expect(errors).toHaveLength(0);
    });
  });
});
