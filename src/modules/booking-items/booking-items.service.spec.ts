import { NotFoundException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { EntityManager, Repository } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { BookingItemNightsService } from '../booking-item-nights/booking-item-nights.service.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { PreparedBookingItem } from './booking-item.types.js';
import { BookingItemsService } from './booking-items.service.js';
import type { BookingItemEntity } from './entities/booking-item.entity.js';

const makeBooking = (overrides: Partial<BookingEntity> = {}): BookingEntity =>
  ({
    id: 'booking-1',
    customer_id: 'customer-1',
    ...overrides,
  }) as BookingEntity;

const makeItem = (
  overrides: Partial<BookingItemEntity> = {},
): BookingItemEntity =>
  ({
    id: 'item-1',
    booking_id: 'booking-1',
    room_type_id: 'room-1',
    room_name_snapshot: 'Deluxe',
    quantity: 1,
    adults: 1,
    children: 0,
    unit_price_snapshot: '100.00',
    subtotal: '100.00',
    nights: [],
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as BookingItemEntity;

describe('BookingItemsService', () => {
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const itemRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
  };
  const bookingRepo = { findOne: vi.fn() };
  const nightsService = { createMany: vi.fn() };
  const i18n = { t: vi.fn((key: string) => key) };

  const itemTxRepo = {
    create: vi.fn((value: unknown) => value),
    save: vi.fn(async (value: { id?: string }) => ({
      ...value,
      id: value.id ?? 'item-1',
    })),
  };

  const manager = {
    getRepository: vi.fn(() => itemTxRepo),
  };

  let service: BookingItemsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new BookingItemsService(
      itemRepo as unknown as Repository<BookingItemEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      nightsService as unknown as BookingItemNightsService,
      i18n as unknown as I18nService,
    );
  });

  describe('createMany', () => {
    it('persists the item snapshot and its nights', async () => {
      nightsService.createMany.mockResolvedValue([]);

      const prepared: PreparedBookingItem = {
        room: { id: 'room-1', name: 'Deluxe' } as never,
        quantity: 2,
        adults: 3,
        children: 1,
        unit_price_snapshot: '100.00',
        subtotal: '200.00',
        nights: [
          {
            stay_date: '2026-12-10',
            unit_price: '100.00',
            quantity: 2,
            subtotal: '200.00',
          },
        ],
      };

      const result = await service.createMany(
        manager as unknown as EntityManager,
        makeBooking(),
        [prepared],
      );

      expect(itemTxRepo.create).toHaveBeenCalledWith({
        booking_id: 'booking-1',
        room_type_id: 'room-1',
        room_name_snapshot: 'Deluxe',
        quantity: 2,
        adults: 3,
        children: 1,
        unit_price_snapshot: '100.00',
        subtotal: '200.00',
      });
      expect(nightsService.createMany).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({ id: 'item-1' }),
        prepared.nights,
      );
      expect(result).toHaveLength(1);
    });
  });

  describe('findByBooking', () => {
    it('hides a booking owned by another customer behind a 404', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );

      await expect(
        service.findByBooking('booking-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('hides a missing booking behind a 404', async () => {
      bookingRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findByBooking('booking-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns items with nights for the owner', async () => {
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      itemRepo.find.mockResolvedValue([
        makeItem({
          nights: [
            {
              id: 'night-1',
              stay_date: '2026-12-10',
              unit_price: '100.00',
              quantity: 1,
              subtotal: '100.00',
            },
          ],
        } as never),
      ]);

      const result = await service.findByBooking('booking-1', customer);

      expect(result).toHaveLength(1);
      expect(result[0].nights[0].stay_date).toBe('2026-12-10');
    });

    it('lets an admin read any booking items', async () => {
      bookingRepo.findOne.mockResolvedValue(
        makeBooking({ customer_id: 'someone-else' }),
      );
      itemRepo.find.mockResolvedValue([]);

      await expect(
        service.findByBooking('booking-1', admin),
      ).resolves.toEqual([]);
    });
  });

  describe('findOne', () => {
    it('reports a missing item as not found', async () => {
      bookingRepo.findOne.mockResolvedValue(makeBooking());
      itemRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findOne('booking-1', 'item-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
