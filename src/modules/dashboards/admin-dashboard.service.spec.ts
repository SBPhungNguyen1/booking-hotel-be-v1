import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from '@nestjs/i18n';
import type { Repository } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import {
  createMockRepository,
  hasSelect,
} from '../../../test/dashboard-repository.mock.js';
import type { QueryRecord } from '../../../test/dashboard-repository.mock.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import type { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { HotelEntity } from '../hotels/entities/hotel.entity.js';
import type { PaymentEntity } from '../payments/entities/payment.entity.js';
import type { RefundEntity } from '../refunds/entities/refund.entity.js';
import type { UserEntity } from '../users/entities/user.entity.js';

const admin = { sub: 'admin-1', roles: [RoleEnum.ADMIN] };

const recentRow = (id: string, createdAt: string) => ({
  id,
  booking_code: `BK-${id}`,
  status: 'CONFIRMED',
  payment_status: 'SUCCESS',
  customer_name: 'Nguyen Van A',
  hotel_id: 'hotel-1',
  hotel_name: 'Sunrise Hotel',
  check_in_date: '2026-12-20',
  check_out_date: '2026-12-22',
  total_amount: '2500000.00',
  currency: 'VND',
  created_at: new Date(createdAt),
});

const buildRouter = () =>
  (query: QueryRecord): unknown => {
    switch (query.alias) {
      case 'user':
        return { total: '5', customers: '3', partners: '2' };
      case 'hotel':
        if (query.terminal === 'count') {
          return 4;
        }
        return [
          { status: 'APPROVED', count: '2' },
          { status: 'PENDING_APPROVAL', count: '1' },
        ];
      case 'booking':
        if (query.terminal === 'count') {
          return 12;
        }
        if (query.selects[0]?.startsWith('to_char')) {
          return [{ date: '2026-12-02', count: '2' }];
        }
        if (query.selects[0] === 'booking.status') {
          return [
            { status: 'PENDING', count: '3' },
            { status: 'CONFIRMED', count: '2' },
          ];
        }
        if (query.selects[0] === 'booking.id') {
          return [
            recentRow('newer', '2026-12-10T10:00:00.000Z'),
            recentRow('older', '2026-12-09T10:00:00.000Z'),
          ];
        }
        if (query.selects[0] === 'hotel.id') {
          return [
            { hotel_id: 'hotel-1', hotel_name: 'Sunrise Hotel', bookings: '9' },
            { hotel_id: 'hotel-2', hotel_name: 'Blue Hotel', bookings: '4' },
          ];
        }
        return [];
      case 'payment':
        if (hasSelect(query, 'payment.status')) {
          return [
            { status: 'SUCCESS', count: '3' },
            { status: 'PENDING', count: '1' },
            { status: 'FAILED', count: '2' },
          ];
        }
        if (hasSelect(query, 'payment.payment_method')) {
          return [
            { method: 'CASH', count: '2' },
            { method: 'STRIPE', count: '3' },
          ];
        }
        if (hasSelect(query, 'to_char')) {
          const monthly = query.selects[0]?.includes("'YYYY-MM'");
          return monthly
            ? [{ date: '2026-12', currency: 'VND', amount: '60.00' }]
            : [
                { date: '2026-12-02', currency: 'VND', amount: '100.00' },
                { date: '2026-12-02', currency: 'USD', amount: '50.00' },
              ];
        }
        if (hasSelect(query, 'hotel.id')) {
          return [
            { hotel_id: 'hotel-1', currency: 'VND', amount: '100.00' },
            { hotel_id: 'hotel-2', currency: 'USD', amount: '50.00' },
          ];
        }
        if (hasSelect(query, 'payment.currency')) {
          return [
            { currency: 'VND', amount: '100.00', count: '2' },
            { currency: 'USD', amount: '50.00', count: '1' },
          ];
        }
        return [];
      case 'refund':
        if (hasSelect(query, 'hotel.id')) {
          return [{ hotel_id: 'hotel-1', currency: 'VND', amount: '10.00' }];
        }
        if (hasSelect(query, 'to_char')) {
          const monthly = query.selects[0]?.includes("'YYYY-MM'");
          return monthly
            ? [{ date: '2026-12', currency: 'VND', amount: '5.00' }]
            : [{ date: '2026-12-02', currency: 'VND', amount: '10.00' }];
        }
        if (hasSelect(query, 'payment.currency')) {
          return [{ currency: 'VND', amount: '10.00' }];
        }
        return [];
      default:
        return undefined;
    }
  };

function createService() {
  const router = buildRouter();
  const userRepo = createMockRepository(router);
  const hotelRepo = createMockRepository(router);
  const bookingRepo = createMockRepository(router);
  const paymentRepo = createMockRepository(router);
  const refundRepo = createMockRepository(router);

  hotelRepo.count.mockResolvedValue(4);
  bookingRepo.count.mockResolvedValue(12);

  const service = new AdminDashboardService(
    userRepo as unknown as Repository<UserEntity>,
    hotelRepo as unknown as Repository<HotelEntity>,
    bookingRepo as unknown as Repository<BookingEntity>,
    paymentRepo as unknown as Repository<PaymentEntity>,
    refundRepo as unknown as Repository<RefundEntity>,
    { get: () => 'Asia/Ho_Chi_Minh' } as unknown as ConfigService,
    { t: (key: string) => key } as unknown as I18nService,
  );

  return { service, hotelRepo, bookingRepo, paymentRepo, refundRepo };
}

describe('AdminDashboardService', () => {
  it('returns global counts without double counting multi-role users', async () => {
    const { service } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      admin,
    );

    expect(result.overview).toMatchObject({
      total_users: 5,
      total_customers: 3,
      total_partners: 2,
      total_hotels: 4,
      total_bookings: 12,
      period_bookings: 12,
      period_successful_payments: 3,
    });
  });

  it('keeps currencies separate and subtracts reserved refunds from revenue', async () => {
    const { service } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      admin,
    );

    expect(result.overview.period_revenue).toEqual([
      { currency: 'USD', amount: '50.00' },
      { currency: 'VND', amount: '90.00' },
    ]);
    expect(result.revenue.by_currency).toEqual([
      { currency: 'USD', amount: '50.00' },
      { currency: 'VND', amount: '90.00' },
    ]);
    expect(result.payments.successful_by_currency).toEqual([
      { currency: 'USD', count: 1 },
      { currency: 'VND', count: 2 },
    ]);
  });

  it('only counts captured SUCCESS payments as revenue', async () => {
    const { service, paymentRepo, refundRepo } = createService();

    await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      admin,
    );

    const currencyQuery = paymentRepo.queries.find(
      (query) =>
        hasSelect(query, 'payment.currency') &&
        !hasSelect(query, 'to_char') &&
        !hasSelect(query, 'hotel.id'),
    );
    const where = currencyQuery?.wheres.join(' ');
    expect(where).toContain('payment.status = :successStatus');
    expect(where).toContain('payment.collected_at IS NOT NULL');
    expect(where).toContain('UPPER(payment.payment_method) <> :cashMethod');
    expect(currencyQuery?.params.successStatus).toBe('SUCCESS');
    expect(currencyQuery?.params.cashMethod).toBe('CASH');

    const refundQuery = refundRepo.queries.find(
      (query) => hasSelect(query, 'payment.currency') && !hasSelect(query, 'hotel.id'),
    );
    expect(refundQuery?.params.refundStatuses).toEqual([
      'PENDING',
      'PROCESSING',
      'SUCCEEDED',
    ]);
  });

  it('applies the selected period to booking and payment queries', async () => {
    const { service, bookingRepo } = createService();

    await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      admin,
    );

    const bookingDateQuery = bookingRepo.queries.find((query) =>
      query.selects[0]?.startsWith('to_char'),
    );
    expect(bookingDateQuery?.params.start).toEqual(
      new Date('2026-11-30T17:00:00.000Z'),
    );
    expect(bookingDateQuery?.params.end).toEqual(
      new Date('2026-12-31T17:00:00.000Z'),
    );
  });

  it('includes a cancelled day with zero bookings in the daily chart', async () => {
    const { service } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-03' },
      admin,
    );

    expect(result.bookings.by_date).toEqual([
      { date: '2026-12-01', count: 0 },
      { date: '2026-12-02', count: 2 },
      { date: '2026-12-03', count: 0 },
    ]);
    expect(result.bookings.by_status).toHaveLength(5);
  });

  it('returns recent bookings in descending creation order', async () => {
    const { service, bookingRepo } = createService();

    const result = await service.getDashboard({}, admin);

    expect(result.recent_bookings.map((booking) => booking.id)).toEqual([
      'newer',
      'older',
    ]);
    const recentQuery = bookingRepo.queries.find(
      (query) => query.selects[0] === 'booking.id',
    );
    expect(
      recentQuery?.orders.some((order) => order.includes('DESC')),
    ).toBe(true);
    expect(recentQuery?.limit).toBe(10);
  });

  it('ranks top hotels by booking count and attaches per-currency revenue', async () => {
    const { service, bookingRepo } = createService();

    const result = await service.getDashboard(
      { from: '2026-12-01', to: '2026-12-31' },
      admin,
    );

    expect(result.top_hotels).toEqual([
      {
        hotel_id: 'hotel-1',
        hotel_name: 'Sunrise Hotel',
        bookings: 9,
        revenue: [{ currency: 'VND', amount: '90.00' }],
      },
      {
        hotel_id: 'hotel-2',
        hotel_name: 'Blue Hotel',
        bookings: 4,
        revenue: [{ currency: 'USD', amount: '50.00' }],
      },
    ]);
    const topQuery = bookingRepo.queries.find(
      (query) => query.selects[0] === 'hotel.id',
    );
    expect(topQuery?.orders[0]).toContain('COUNT(DISTINCT booking.id) DESC');
    expect(topQuery?.limit).toBe(10);
  });

  it('returns zero and empty statistics for an empty database', async () => {
    const empty = () => undefined;
    const userRepo = createMockRepository(empty);
    const hotelRepo = createMockRepository(empty);
    const bookingRepo = createMockRepository(empty);
    const paymentRepo = createMockRepository(empty);
    const refundRepo = createMockRepository(empty);

    const service = new AdminDashboardService(
      userRepo as unknown as Repository<UserEntity>,
      hotelRepo as unknown as Repository<HotelEntity>,
      bookingRepo as unknown as Repository<BookingEntity>,
      paymentRepo as unknown as Repository<PaymentEntity>,
      refundRepo as unknown as Repository<RefundEntity>,
      { get: () => 'Asia/Ho_Chi_Minh' } as unknown as ConfigService,
      { t: (key: string) => key } as unknown as I18nService,
    );

    const result = await service.getDashboard({}, admin);

    expect(result.overview).toMatchObject({
      total_users: 0,
      total_customers: 0,
      total_partners: 0,
      total_hotels: 0,
      total_bookings: 0,
      period_bookings: 0,
      period_successful_payments: 0,
      period_revenue: [],
    });
    expect(result.recent_bookings).toEqual([]);
    expect(result.top_hotels).toEqual([]);
    expect(result.revenue.by_date).toEqual([]);
  });

  it('rejects non-admin callers', async () => {
    const { service } = createService();

    await expect(
      service.getDashboard({}, { sub: 'user-1', roles: [RoleEnum.CUSTOMER] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a start date after the end date', async () => {
    const { service } = createService();

    await expect(
      service.getDashboard(
        { from: '2026-12-31', to: '2026-12-01' },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
