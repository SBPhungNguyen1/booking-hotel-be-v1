import { NotFoundException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import type { EntityManager, Repository } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingItemNightsService } from './booking-item-nights.service.js';
import type { BookingItemNightEntity } from './entities/booking-item-night.entity.js';

const makeNight = (
  overrides: Partial<BookingItemNightEntity> = {},
): BookingItemNightEntity =>
  ({
    id: 'night-1',
    booking_item_id: 'item-1',
    stay_date: '2026-12-10',
    unit_price: '100.00',
    quantity: 1,
    subtotal: '100.00',
    ...overrides,
  }) as BookingItemNightEntity;

describe('BookingItemNightsService', () => {
  const customer = { sub: 'customer-1', roles: [RoleEnum.CUSTOMER] };
  const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

  const nightRepo = {
    find: vi.fn(),
  };
  const itemRepo = {
    findOne: vi.fn(),
  };
  const bookingRepo = {
    findOne: vi.fn(),
  };
  const i18n = { t: vi.fn((key: string) => key) };

  const nightTxRepo = {
    create: vi.fn((value: unknown) => value),
    save: vi.fn(async (value: unknown) => value),
  };

  const manager = {
    getRepository: vi.fn(() => nightTxRepo),
  };

  let service: BookingItemNightsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new BookingItemNightsService(
      nightRepo as unknown as Repository<BookingItemNightEntity>,
      itemRepo as unknown as Repository<BookingItemEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      i18n as unknown as I18nService,
    );
  });

  describe('createMany', () => {
    it('creates one snapshot per occupied night', async () => {
      const result = await service.createMany(
        manager as unknown as EntityManager,
        { id: 'item-1' } as BookingItemEntity,
        [
          {
            stay_date: '2026-12-10',
            unit_price: '100.00',
            quantity: 2,
            subtotal: '200.00',
          },
          {
            stay_date: '2026-12-11',
            unit_price: '120.00',
            quantity: 2,
            subtotal: '240.00',
          },
        ],
      );

      expect(nightTxRepo.create).toHaveBeenCalledTimes(2);
      expect(nightTxRepo.create).toHaveBeenNthCalledWith(1, {
        booking_item_id: 'item-1',
        stay_date: '2026-12-10',
        unit_price: '100.00',
        quantity: 2,
        subtotal: '200.00',
      });
      expect(result).toHaveLength(2);
    });

    it('does nothing when there are no nights', async () => {
      const result = await service.createMany(
        manager as unknown as EntityManager,
        { id: 'item-1' } as BookingItemEntity,
        [],
      );

      expect(nightTxRepo.save).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });
  });

  describe('findByItem', () => {
    it('hides a booking owned by another customer behind a 404', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 'booking-1',
        customer_id: 'someone-else',
      });

      await expect(
        service.findByItem('booking-1', 'item-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('reports a missing item as not found', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 'booking-1',
        customer_id: 'customer-1',
      });
      itemRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findByItem('booking-1', 'item-1', customer),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns the nightly snapshots for the owner', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 'booking-1',
        customer_id: 'customer-1',
      });
      itemRepo.findOne.mockResolvedValue({ id: 'item-1' });
      nightRepo.find.mockResolvedValue([makeNight()]);

      const result = await service.findByItem(
        'booking-1',
        'item-1',
        customer,
      );

      expect(result).toEqual([
        {
          id: 'night-1',
          stay_date: '2026-12-10',
          unit_price: '100.00',
          quantity: 1,
          subtotal: '100.00',
        },
      ]);
    });

    it('lets an admin read nights of any booking', async () => {
      bookingRepo.findOne.mockResolvedValue({
        id: 'booking-1',
        customer_id: 'someone-else',
      });
      itemRepo.findOne.mockResolvedValue({ id: 'item-1' });
      nightRepo.find.mockResolvedValue([]);

      await expect(
        service.findByItem('booking-1', 'item-1', admin),
      ).resolves.toEqual([]);
    });
  });
});
