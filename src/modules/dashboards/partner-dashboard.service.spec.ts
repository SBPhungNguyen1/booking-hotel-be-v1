import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  createMockRepository,
  hasSelect,
} from '../../../test/dashboard-repository.mock.js';
import type {
  MockRepository,
  QueryRecord,
} from '../../../test/dashboard-repository.mock.js';
import { PartnerDashboardService } from './partner-dashboard.service.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { HotelEntity } from '../hotels/entities/hotel.entity.js';
import type { PartnerEntity } from '../partners/entities/partner.entity.js';
import type { PaymentEntity } from '../payments/entities/payment.entity.js';
import type { RefundEntity } from '../refunds/entities/refund.entity.js';

const partner = { sub: 'partner-user-1', roles: [RoleEnum.PARTNER] };

const buildRouter =
  (options: { hotels?: { id: string; name: string }[] } = {}) =>
  (query: QueryRecord): unknown => {
    switch (query.alias) {
      case 'findOne':
        return { id: 'partner-1' };
      case 'find':
        return options.hotels ?? [{ id: 'hotel-1', name: 'Sunrise Hotel' }];
      case 'hotel':
        return [
          { status: 'APPROVED', count: '1' },
          { status: 'DRAFT', count: '1' },
        ];
      case 'booking':
        if (query.terminal === 'count') {
          return 20;
        }
        if (query.selects[0]?.startsWith('to_char')) {
          return [{ date: '2026-12-02', count: '3' }];
        }
        if (query.selects[0] === 'booking.status') {
          return [
            { status: 'PENDING', count: '2' },
            { status: 'CONFIRMED', count: '3' },
            { status: 'COMPLETED', count: '1' },
            { status: 'CANCELLED', count: '1' },
          ];
        }
        if (query.selects[0] === 'hotel.id') {
          return [{ hotel_id: 'hotel-1', bookings: '7' }];
        }
        if (query.selects[0] === 'booking.id') {
          return [
            {
              id: 'booking-1',
              booking_code: 'BK-1',
              status: 'CONFIRMED',
              payment_status: 'SUCCESS',
              customer_name: 'Nguyen Van A',
              hotel_id: 'hotel-1',
              hotel_name: 'Sunrise Hotel',
              check_in_date: '2026-12-20',
              check_out_date: '2026-12-22',
              total_amount: '2500000.00',
              currency: 'VND',
              created_at: new Date('2026-12-10T10:00:00.000Z'),
            },
          ];
        }
        return [];
      case 'payment':
        if (hasSelect(query, 'payment.status')) {
          return [
            { status: 'SUCCESS', count: '4' },
            { status: 'PENDING', count: '1' },
          ];
        }
        if (hasSelect(query, 'payment.payment_method')) {
          return [{ method: 'CASH', count: '2' }];
        }
        if (hasSelect(query, 'to_char')) {
          const monthly = query.selects[0]?.includes("'YYYY-MM'");
          return monthly
            ? [{ date: '2026-12', currency: 'VND', amount: '120.00' }]
            : [{ date: '2026-12-02', currency: 'VND', amount: '200.00' }];
        }
        if (hasSelect(query, 'hotel.id')) {
          return [{ hotel_id: 'hotel-1', currency: 'VND', amount: '200.00' }];
        }
        if (hasSelect(query, 'payment.currency')) {
          return [
            { currency: 'VND', amount: '200.00', count: '4' },
            { currency: 'USD', amount: '30.00', count: '1' },
          ];
        }
        return [];
      case 'refund':
        if (hasSelect(query, 'hotel.id')) {
          return [{ hotel_id: 'hotel-1', currency: 'VND', amount: '20.00' }];
        }
        if (hasSelect(query, 'to_char')) {
          const monthly = query.selects[0]?.includes("'YYYY-MM'");
          return monthly
            ? [{ date: '2026-12', currency: 'VND', amount: '20.00' }]
            : [{ date: '2026-12-02', currency: 'VND', amount: '20.00' }];
        }
        if (hasSelect(query, 'payment.currency')) {
          return [{ currency: 'VND', amount: '20.00' }];
        }
        return [];
      default:
        return undefined;
    }
  };

function createService(options: { hotels?: { id: string; name: string }[] } = {}) {
  const router = buildRouter(options);
  const partnerRepo = createMockRepository(router);
  const hotelRepo = createMockRepository(router);
  const bookingRepo = createMockRepository(router);
  const paymentRepo = createMockRepository(router);
  const refundRepo = createMockRepository(router);

  const service = new PartnerDashboardService(
    partnerRepo as unknown as Repository<PartnerEntity>,
    hotelRepo as unknown as Repository<HotelEntity>,
    bookingRepo as unknown as Repository<BookingEntity>,
    paymentRepo as unknown as Repository<PaymentEntity>,
    refundRepo as unknown as Repository<RefundEntity>,
    { get: () => 'Asia/Ho_Chi_Minh' } as unknown as ConfigService,
    { t: (key: string) => key } as unknown as I18nService,
  );

  return {
    service,
    partnerRepo,
    hotelRepo,
    bookingRepo,
    paymentRepo,
    refundRepo,
  };
}

function scopedRepositories(repositories: MockRepository[]): QueryRecord[] {
  return repositories.flatMap((repository) =>
    repository.queries.filter(
      (query) =>
        query.terminal !== undefined &&
        query.alias !== 'findOne' &&
        query.alias !== 'find',
    ),
  );
}

describe('PartnerDashboardService', () => {
  it('resolves the partner from the authenticated user', async () => {
    const { service, partnerRepo } = createService();

    await service.getDashboard({}, partner);

    expect(partnerRepo.findOne).toHaveBeenCalledWith({
      where: { user_id: 'partner-user-1' },
      select: { id: true },
    });
  });

  it('scopes every dashboard query to the partner hotels', async () => {
    const {
      service,
      hotelRepo,
      bookingRepo,
      paymentRepo,
      refundRepo,
    } = createService();

    await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      partner,
    );

    const scoped = scopedRepositories([
      hotelRepo,
      bookingRepo,
      paymentRepo,
      refundRepo,
    ]);

    expect(
      scoped.every((query) => query.params.partnerId === 'partner-1'),
    ).toBe(true);
    expect(
      scoped.some((query) =>
        query.wheres.some((where) =>
          where.includes('scope_hotel.partner_id = :partnerId'),
        ),
      ),
    ).toBe(true);
  });

  it("returns only the partner's own hotels", async () => {
    const { service, hotelRepo } = createService();

    const result = await service.getDashboard({}, partner);

    expect(hotelRepo.find).toHaveBeenCalledWith({
      where: { partner_id: 'partner-1' },
      select: { id: true, name: true },
      order: { name: 'ASC' },
    });
    expect(result.top_hotels.map((hotel) => hotel.hotel_id)).toEqual([
      'hotel-1',
    ]);
  });

  it('returns the scoped overview and recent bookings', async () => {
    const { service } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      partner,
    );

    expect(result.overview).toMatchObject({
      total_hotels: 2,
      active_hotels: 1,
      total_bookings: 20,
      period_bookings: 7,
      pending_bookings: 2,
      confirmed_bookings: 3,
      completed_bookings: 1,
      cancelled_bookings: 1,
      period_successful_payments: 5,
    });
    expect(result.recent_bookings.map((booking) => booking.id)).toEqual([
      'booking-1',
    ]);
    expect(result.recent_bookings[0]?.hotel_id).toBe('hotel-1');
  });

  it('computes net revenue per currency for owned hotels only', async () => {
    const { service, paymentRepo } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      partner,
    );

    expect(result.revenue.by_currency).toEqual([
      { currency: 'USD', amount: '30.00' },
      { currency: 'VND', amount: '180.00' },
    ]);
    expect(result.revenue.by_hotel).toEqual([
      {
        hotel_id: 'hotel-1',
        hotel_name: 'Sunrise Hotel',
        bookings: 7,
        revenue: [{ currency: 'VND', amount: '180.00' }],
      },
    ]);

    const currencyQuery = paymentRepo.queries.find(
      (query) =>
        hasSelect(query, 'payment.currency') &&
        !hasSelect(query, 'to_char') &&
        !hasSelect(query, 'hotel.id'),
    );
    const where = currencyQuery?.wheres.join(' ');
    expect(where).toContain('scope_hotel.partner_id = :partnerId');
    expect(where).toContain('payment.status = :successStatus');
    expect(where).toContain('payment.collected_at IS NOT NULL');
    expect(where).toContain('UPPER(payment.payment_method) <> :cashMethod');
  });

  it('applies date filters to scoped queries', async () => {
    const { service, bookingRepo } = createService();

    await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      partner,
    );

    const dateQuery = bookingRepo.queries.find((query) =>
      query.selects[0]?.startsWith('to_char'),
    );
    expect(dateQuery?.params.start).toEqual(
      new Date('2026-11-30T17:00:00.000Z'),
    );
    expect(dateQuery?.params.end).toEqual(
      new Date('2026-12-31T17:00:00.000Z'),
    );
  });

  it('returns empty statistics when the partner owns no hotels', async () => {
    const { service } = createService({ hotels: [] });

    const result = await service.getDashboard({}, partner);

    expect(result.top_hotels).toEqual([]);
    expect(result.bookings.by_hotel).toEqual([]);
    expect(result.revenue.by_hotel).toEqual([]);
    expect(result.hotels.total).toBe(2);
  });

  it('returns 404 when the user has no partner profile', async () => {
    const { service, partnerRepo } = createService();
    partnerRepo.findOne.mockResolvedValueOnce(null);

    await expect(service.getDashboard({}, partner)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects callers without the PARTNER role', async () => {
    const { service } = createService();

    await expect(
      service.getDashboard({}, { sub: 'admin-1', roles: [RoleEnum.ADMIN] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a start date after the end date', async () => {
    const { service } = createService();

    await expect(
      service.getDashboard(
        { from: '2026-12-31', to: '2026-12-01' },
        partner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
