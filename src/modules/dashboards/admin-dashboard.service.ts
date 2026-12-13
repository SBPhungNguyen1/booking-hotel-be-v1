import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import {
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/payment.enum.js';
import { REFUND_RESERVED_STATUSES } from '../../common/enums/refund.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundEntity } from '../refunds/entities/refund.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto.js';
import {
  AdminBookingStatsDto,
  AdminDashboardResponseDto,
  AdminHotelStatsDto,
  AdminOverviewDto,
  AdminPaymentStatsDto,
  AdminRevenueStatsDto,
} from './dto/admin-dashboard-response.dto.js';
import {
  CurrencyAggregateRow,
  DASHBOARD_TIME_ZONE,
  HotelRevenueRow,
  TimeSeriesRow,
  completeMethodCounts,
  completeStatusCounts,
  netRevenueByCurrency,
  netRevenueByHotel,
  netRevenueTimeSeries,
  resolveDashboardPeriod,
  successfulPaymentCounts,
  zeroFillDailyCounts,
} from './utils/dashboard-period.util.js';
import type { ResolvedDashboardPeriod } from './utils/dashboard-period.util.js';
import type { RecentBookingDto } from './dto/dashboard-common.dto.js';

const RECENT_BOOKINGS_LIMIT = 10;
const TOP_HOTELS_LIMIT = 10;

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

interface RecentBookingRow {
  id: string;
  booking_code: string;
  status: string;
  payment_status: string | null;
  customer_name: string;
  hotel_id: string | null;
  hotel_name: string | null;
  check_in_date: string;
  check_out_date: string;
  total_amount: string;
  currency: string;
  created_at: Date;
}

interface HotelBookingCountRow {
  hotel_id: string;
  hotel_name: string;
  bookings: string | number | null;
}

/**
 * Platform-wide statistics. Every number comes from persisted rows and is
 * aggregated by PostgreSQL; no booking or payment collection is loaded into
 * application memory.
 *
 * Revenue definition: payments with status SUCCESS whose money was collected
 * (`paid_at` inside the period, and not CASH before `collected_at`), minus
 * refunds reserved or completed against those payments. Each currency is
 * reported separately.
 */
@Injectable()
export class AdminDashboardService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    @InjectRepository(PaymentEntity)
    private readonly paymentRepo: Repository<PaymentEntity>,

    @InjectRepository(RefundEntity)
    private readonly refundRepo: Repository<RefundEntity>,

    private readonly config: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  private timeZone(): string {
    return this.config.get<string>('TZ') ?? DASHBOARD_TIME_ZONE;
  }

  private assertAdmin(requester: Requester): void {
    if (!requester.roles?.includes(RoleEnum.ADMIN)) {
      throw new ForbiddenException(
        this.i18n.t('errors.dashboard.adminRequiresAdmin'),
      );
    }
  }

  private resolvePeriod(query: AdminDashboardQueryDto): ResolvedDashboardPeriod {
    try {
      return resolveDashboardPeriod(
        query.from,
        query.to,
        this.timeZone(),
      );
    } catch {
      throw new BadRequestException(
        this.i18n.t('errors.dashboard.invalidDateRange'),
      );
    }
  }

  private applyCapturedPaymentFilters(
    qb: SelectQueryBuilder<any>,
    period: ResolvedDashboardPeriod,
  ): void {
    qb.andWhere('payment.status = :successStatus', {
      successStatus: PaymentStatus.SUCCESS,
    })
      .andWhere(
        '(UPPER(payment.payment_method) <> :cashMethod OR payment.collected_at IS NOT NULL)',
        { cashMethod: PaymentMethod.CASH },
      )
      .andWhere('payment.paid_at >= :start AND payment.paid_at < :end', {
        start: period.start,
        end: period.endExclusive,
      });
  }

  async getDashboard(
    query: AdminDashboardQueryDto,
    requester: Requester,
  ): Promise<AdminDashboardResponseDto> {
    this.assertAdmin(requester);

    const period = this.resolvePeriod(query);

    const [
      overview,
      hotels,
      bookings,
      payments,
      revenue,
      recentBookings,
      topHotels,
    ] = await Promise.all([
      this.loadOverview(period),
      this.loadHotelStats(),
      this.loadBookingStats(period),
      this.loadPaymentStats(period),
      this.loadRevenueStats(period),
      this.loadRecentBookings(),
      this.loadTopHotels(period),
    ]);

    return {
      period: {
        from: period.from,
        to: period.to,
        timezone: period.timezone,
      },
      overview,
      hotels,
      bookings,
      payments,
      revenue,
      recent_bookings: recentBookings,
      top_hotels: topHotels,
    };
  }

  private async loadOverview(
    period: ResolvedDashboardPeriod,
  ): Promise<AdminOverviewDto> {
    const userRow = await this.userRepo
      .createQueryBuilder('user')
      .leftJoin('user.roles', 'role')
      .select('COUNT(DISTINCT user.id)', 'total')
      .addSelect(
        'COUNT(DISTINCT CASE WHEN role.name = :customerRole THEN user.id END)',
        'customers',
      )
      .addSelect(
        'COUNT(DISTINCT CASE WHEN role.name = :partnerRole THEN user.id END)',
        'partners',
      )
      .setParameters({
        customerRole: RoleEnum.CUSTOMER,
        partnerRole: RoleEnum.PARTNER,
      })
      .getRawOne<{
        total: string | null;
        customers: string | null;
        partners: string | null;
      }>();

    const revenueRows = await this.loadGrossRevenueByCurrency(period);
    const refundRows = await this.loadRefundRevenueByCurrency(period);

    const [totalHotels, totalBookings, periodBookings] = await Promise.all([
      this.hotelRepo.count(),
      this.bookingRepo.count(),
      this.bookingRepo
        .createQueryBuilder('booking')
        .where('booking.created_at >= :start AND booking.created_at < :end', {
          start: period.start,
          end: period.endExclusive,
        })
        .getCount(),
    ]);

    const successfulCount = successfulPaymentCounts(revenueRows).reduce(
      (total, item) => total + item.count,
      0,
    );

    return {
      total_users: Number(userRow?.total ?? 0),
      total_customers: Number(userRow?.customers ?? 0),
      total_partners: Number(userRow?.partners ?? 0),
      total_hotels: totalHotels,
      total_bookings: totalBookings,
      period_bookings: periodBookings,
      period_successful_payments: successfulCount,
      period_revenue: netRevenueByCurrency(revenueRows, refundRows),
    };
  }

  private async loadHotelStats(): Promise<AdminHotelStatsDto> {
    const rows = await this.hotelRepo
      .createQueryBuilder('hotel')
      .select('hotel.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('hotel.status')
      .getRawMany<{ status: string; count: string }>();

    return {
      total: await this.hotelRepo.count(),
      by_status: completeStatusCounts(rows, Object.values(HotelStatus)),
    };
  }

  private async loadBookingStats(
    period: ResolvedDashboardPeriod,
  ): Promise<AdminBookingStatsDto> {
    const byStatus = await this.bookingRepo
      .createQueryBuilder('booking')
      .select('booking.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('booking.created_at >= :start AND booking.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .groupBy('booking.status')
      .getRawMany<{ status: string; count: string }>();

    const byDate = await this.bookingRepo
      .createQueryBuilder('booking')
      .select(
        "to_char(booking.created_at AT TIME ZONE :timeZone, 'YYYY-MM-DD')",
        'date',
      )
      .addSelect('COUNT(*)', 'count')
      .where('booking.created_at >= :start AND booking.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .setParameter('timeZone', period.timezone)
      .groupBy(
        "to_char(booking.created_at AT TIME ZONE :timeZone, 'YYYY-MM-DD')",
      )
      .getRawMany<{ date: string; count: string }>();

    const totalInPeriod = byStatus.reduce(
      (total, row) => total + Number(row.count),
      0,
    );

    return {
      total_in_period: totalInPeriod,
      by_status: completeStatusCounts(byStatus, Object.values(BookingStatus)),
      by_date: zeroFillDailyCounts(period.from, period.to, byDate),
    };
  }

  private async loadPaymentStats(
    period: ResolvedDashboardPeriod,
  ): Promise<AdminPaymentStatsDto> {
    const byStatus = await this.paymentRepo
      .createQueryBuilder('payment')
      .select('payment.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('payment.created_at >= :start AND payment.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .groupBy('payment.status')
      .getRawMany<{ status: string; count: string }>();

    const byMethod = await this.paymentRepo
      .createQueryBuilder('payment')
      .select('payment.payment_method', 'method')
      .addSelect('COUNT(*)', 'count')
      .where('payment.created_at >= :start AND payment.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .groupBy('payment.payment_method')
      .getRawMany<{ method: string; count: string }>();

    const successfulRows = await this.loadGrossRevenueByCurrency(period);

    return {
      by_status: completeStatusCounts(byStatus, Object.values(PaymentStatus)),
      by_method: completeMethodCounts(byMethod, Object.values(PaymentMethod)),
      successful_by_currency: successfulPaymentCounts(successfulRows).map(
        ({ currency, count }) => ({ currency, count }),
      ),
    };
  }

  private loadGrossRevenueByCurrency(
    period: ResolvedDashboardPeriod,
  ): Promise<CurrencyAggregateRow[]> {
    const qb = this.paymentRepo
      .createQueryBuilder('payment')
      .select('payment.currency', 'currency')
      .addSelect('SUM(payment.amount)', 'amount')
      .addSelect('COUNT(*)', 'count')
      .groupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<CurrencyAggregateRow>();
  }

  private loadRefundRevenueByCurrency(
    period: ResolvedDashboardPeriod,
  ): Promise<CurrencyAggregateRow[]> {
    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment')
      .select('payment.currency', 'currency')
      .addSelect('SUM(refund.amount)', 'amount')
      .where('refund.status IN (:...refundStatuses)', {
        refundStatuses: [...REFUND_RESERVED_STATUSES],
      })
      .groupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<CurrencyAggregateRow>();
  }

  private async loadRevenueStats(
    period: ResolvedDashboardPeriod,
  ): Promise<AdminRevenueStatsDto> {
    const [
      grossByCurrency,
      refundsByCurrency,
      grossByDate,
      refundsByDate,
      grossByMonth,
      refundsByMonth,
    ] = await Promise.all([
      this.loadGrossRevenueByCurrency(period),
      this.loadRefundRevenueByCurrency(period),
      this.loadPaymentTimeSeries(period, 'YYYY-MM-DD'),
      this.loadRefundTimeSeries(period, 'YYYY-MM-DD'),
      this.loadPaymentTimeSeries(period, 'YYYY-MM'),
      this.loadRefundTimeSeries(period, 'YYYY-MM'),
    ]);

    const daily = netRevenueTimeSeries(grossByDate, refundsByDate).map(
      (item) => ({ date: item.date, amounts: item.amounts }),
    );
    const monthly = netRevenueTimeSeries(grossByMonth, refundsByMonth).map(
      (item) => ({ month: item.date, amounts: item.amounts }),
    );

    return {
      by_currency: netRevenueByCurrency(grossByCurrency, refundsByCurrency),
      by_date: daily,
      by_month: monthly,
    };
  }

  private loadPaymentTimeSeries(
    period: ResolvedDashboardPeriod,
    pattern: string,
  ): Promise<TimeSeriesRow[]> {
    const qb = this.paymentRepo
      .createQueryBuilder('payment')
      .select(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
        'date',
      )
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(payment.amount)', 'amount')
      .setParameter('timeZone', period.timezone)
      .groupBy(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
      )
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<TimeSeriesRow>();
  }

  private loadRefundTimeSeries(
    period: ResolvedDashboardPeriod,
    pattern: string,
  ): Promise<TimeSeriesRow[]> {
    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment')
      .select(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
        'date',
      )
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(refund.amount)', 'amount')
      .where('refund.status IN (:...refundStatuses)', {
        refundStatuses: [...REFUND_RESERVED_STATUSES],
      })
      .setParameter('timeZone', period.timezone)
      .groupBy(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
      )
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<TimeSeriesRow>();
  }

  private async loadRecentBookings(): Promise<RecentBookingDto[]> {
    const rows = await this.bookingRepo
      .createQueryBuilder('booking')
      .innerJoin('booking.customer', 'customer')
      .select('booking.id', 'id')
      .addSelect('booking.booking_code', 'booking_code')
      .addSelect('booking.status', 'status')
      .addSelect('customer.full_name', 'customer_name')
      .addSelect('booking.check_in_date', 'check_in_date')
      .addSelect('booking.check_out_date', 'check_out_date')
      .addSelect('booking.total_amount', 'total_amount')
      .addSelect('booking.currency', 'currency')
      .addSelect('booking.created_at', 'created_at')
      .addSelect(
        `(SELECT payment.status FROM payments payment
          WHERE payment.booking_id = booking.id
          ORDER BY CASE WHEN payment.status = :successStatus THEN 0 ELSE 1 END,
                   payment.created_at DESC
          LIMIT 1)`,
        'payment_status',
      )
      .addSelect(
        `(SELECT hotel.id FROM booking_items item
          INNER JOIN room_types room ON room.id = item.room_type_id
          INNER JOIN hotels hotel ON hotel.id = room.hotel_id
          WHERE item.booking_id = booking.id
          ORDER BY item.created_at ASC
          LIMIT 1)`,
        'hotel_id',
      )
      .addSelect(
        `(SELECT hotel.name FROM booking_items item
          INNER JOIN room_types room ON room.id = item.room_type_id
          INNER JOIN hotels hotel ON hotel.id = room.hotel_id
          WHERE item.booking_id = booking.id
          ORDER BY item.created_at ASC
          LIMIT 1)`,
        'hotel_name',
      )
      .setParameter('successStatus', PaymentStatus.SUCCESS)
      .orderBy('booking.created_at', 'DESC')
      .addOrderBy('booking.id', 'DESC')
      .limit(RECENT_BOOKINGS_LIMIT)
      .getRawMany<RecentBookingRow>();

    return rows.map((row) => ({
      id: row.id,
      booking_code: row.booking_code,
      status: row.status,
      payment_status: row.payment_status,
      customer_name: row.customer_name,
      hotel_id: row.hotel_id ?? null,
      hotel_name: row.hotel_name ?? null,
      check_in_date: row.check_in_date,
      check_out_date: row.check_out_date,
      total_amount: row.total_amount,
      currency: row.currency,
      created_at: row.created_at,
    }));
  }

  private async loadTopHotels(
    period: ResolvedDashboardPeriod,
  ): Promise<AdminDashboardResponseDto['top_hotels']> {
    const bookingRows = await this.bookingRepo
      .createQueryBuilder('booking')
      .innerJoin('booking.items', 'item')
      .innerJoin('item.room_type', 'room')
      .innerJoin('room.hotel', 'hotel')
      .select('hotel.id', 'hotel_id')
      .addSelect('hotel.name', 'hotel_name')
      .addSelect('COUNT(DISTINCT booking.id)', 'bookings')
      .where('booking.created_at >= :start AND booking.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .groupBy('hotel.id')
      .addGroupBy('hotel.name')
      .orderBy('COUNT(DISTINCT booking.id)', 'DESC')
      .addOrderBy('hotel.name', 'ASC')
      .limit(TOP_HOTELS_LIMIT)
      .getRawMany<HotelBookingCountRow>();

    if (bookingRows.length === 0) {
      return [];
    }

    const hotelIds = bookingRows.map((row) => row.hotel_id);

    const [grossRows, refundRows] = await Promise.all([
      this.loadHotelRevenue(period, hotelIds),
      this.loadHotelRefunds(period, hotelIds),
    ]);
    const revenueByHotel = netRevenueByHotel(grossRows, refundRows);

    return bookingRows.map((row) => ({
      hotel_id: row.hotel_id,
      hotel_name: row.hotel_name,
      bookings: Number(row.bookings ?? 0),
      revenue: revenueByHotel.get(row.hotel_id) ?? [],
    }));
  }

  private loadHotelRevenue(
    period: ResolvedDashboardPeriod,
    hotelIds: string[],
  ): Promise<HotelRevenueRow[]> {
    const qb = this.paymentRepo
      .createQueryBuilder('payment')
      .innerJoin('payment.booking', 'booking')
      .innerJoin(
        HotelEntity,
        'hotel',
        'EXISTS (SELECT 1 FROM booking_items item ' +
          'INNER JOIN room_types room ON room.id = item.room_type_id ' +
          'WHERE item.booking_id = booking.id AND room.hotel_id = hotel.id)',
      )
      .select('hotel.id', 'hotel_id')
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(payment.amount)', 'amount')
      .andWhere('hotel.id IN (:...hotelIds)', { hotelIds })
      .groupBy('hotel.id')
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<HotelRevenueRow>();
  }

  private loadHotelRefunds(
    period: ResolvedDashboardPeriod,
    hotelIds: string[],
  ): Promise<HotelRevenueRow[]> {
    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment')
      .innerJoin('payment.booking', 'booking')
      .innerJoin(
        HotelEntity,
        'hotel',
        'EXISTS (SELECT 1 FROM booking_items item ' +
          'INNER JOIN room_types room ON room.id = item.room_type_id ' +
          'WHERE item.booking_id = booking.id AND room.hotel_id = hotel.id)',
      )
      .select('hotel.id', 'hotel_id')
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(refund.amount)', 'amount')
      .where('refund.status IN (:...refundStatuses)', {
        refundStatuses: [...REFUND_RESERVED_STATUSES],
      })
      .andWhere('hotel.id IN (:...hotelIds)', { hotelIds })
      .groupBy('hotel.id')
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<HotelRevenueRow>();
  }
}
