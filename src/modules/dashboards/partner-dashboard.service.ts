import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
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
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundEntity } from '../refunds/entities/refund.entity.js';
import { PartnerDashboardQueryDto } from './dto/partner-dashboard-query.dto.js';
import {
  PartnerBookingStatsDto,
  PartnerDashboardResponseDto,
  PartnerHotelStatsDto,
  PartnerOverviewDto,
  PartnerPaymentStatsDto,
  PartnerRevenueStatsDto,
} from './dto/partner-dashboard-response.dto.js';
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
import type {
  HotelPerformanceDto,
  RecentBookingDto,
} from './dto/dashboard-common.dto.js';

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
  bookings: string | number | null;
}

/**
 * Statistics for hotels owned by the authenticated partner. Ownership is
 * resolved from the JWT and applied inside every SQL query; the client never
 * supplies a partner or user identifier.
 *
 * Revenue uses the same definition as the admin dashboard: SUCCESS payments
 * that were actually collected, minus reserved or completed refunds, grouped
 * by currency.
 */
@Injectable()
export class PartnerDashboardService {
  constructor(
    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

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

  private assertPartner(requester: Requester): void {
    if (!requester.roles?.includes(RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.dashboard.partnerRequiresPartner'),
      );
    }
  }

  private resolvePeriod(
    query: PartnerDashboardQueryDto,
  ): ResolvedDashboardPeriod {
    try {
      return resolveDashboardPeriod(query.from, query.to, this.timeZone());
    } catch {
      throw new BadRequestException(
        this.i18n.t('errors.dashboard.invalidDateRange'),
      );
    }
  }

  private async resolvePartnerId(userId: string): Promise<string> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner.id;
  }

  // A booking belongs to the partner when one of its items is a room type of
  // an owned hotel. The EXISTS keeps booking counts independent of the number
  // of items and enforces ownership in the database query.
  private partnerBookingScope(bookingAlias: string): string {
    return (
      'EXISTS (SELECT 1 FROM booking_items scope_item ' +
      'INNER JOIN room_types scope_room ON scope_room.id = scope_item.room_type_id ' +
      `WHERE scope_item.booking_id = ${bookingAlias}.id ` +
      'AND scope_room.hotel_id IN (SELECT scope_hotel.id FROM hotels scope_hotel ' +
      'WHERE scope_hotel.partner_id = :partnerId))'
    );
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
    query: PartnerDashboardQueryDto,
    requester: Requester,
  ): Promise<PartnerDashboardResponseDto> {
    this.assertPartner(requester);

    const period = this.resolvePeriod(query);
    const partnerId = await this.resolvePartnerId(requester.sub);

    const [
      overview,
      hotels,
      bookings,
      payments,
      revenue,
      recentBookings,
      hotelPerformance,
    ] = await Promise.all([
      this.loadOverview(period, partnerId),
      this.loadHotelStats(partnerId),
      this.loadBookingStats(period, partnerId),
      this.loadPaymentStats(period, partnerId),
      this.loadRevenueStats(period, partnerId),
      this.loadRecentBookings(partnerId),
      this.loadHotelPerformance(period, partnerId),
    ]);

    return {
      period: {
        from: period.from,
        to: period.to,
        timezone: period.timezone,
      },
      overview,
      hotels,
      bookings: {
        total_in_period: bookings.total_in_period,
        by_status: bookings.by_status,
        by_date: bookings.by_date,
        by_hotel: hotelPerformance,
      },
      payments,
      revenue: {
        by_currency: revenue.by_currency,
        by_date: revenue.by_date,
        by_month: revenue.by_month,
        by_hotel: hotelPerformance,
      },
      recent_bookings: recentBookings,
      top_hotels: [...hotelPerformance]
        .sort(
          (left, right) =>
            right.bookings - left.bookings ||
            left.hotel_name.localeCompare(right.hotel_name),
        )
        .slice(0, TOP_HOTELS_LIMIT),
    };
  }

  private async loadOverview(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<PartnerOverviewDto> {
    const [hotels, bookings, grossRows, refundRows] = await Promise.all([
      this.loadHotelStats(partnerId),
      this.loadBookingStats(period, partnerId),
      this.loadGrossRevenueByCurrency(period, partnerId),
      this.loadRefundRevenueByCurrency(period, partnerId),
    ]);

    const statusCount = (status: BookingStatus): number =>
      bookings.by_status.find((item) => item.status === status)?.count ?? 0;

    return {
      total_hotels: hotels.total,
      active_hotels: hotels.active,
      total_bookings: await this.countPartnerBookings(partnerId),
      period_bookings: bookings.total_in_period,
      pending_bookings: statusCount(BookingStatus.PENDING),
      confirmed_bookings: statusCount(BookingStatus.CONFIRMED),
      completed_bookings: statusCount(BookingStatus.COMPLETED),
      cancelled_bookings: statusCount(BookingStatus.CANCELLED),
      period_successful_payments: successfulPaymentCounts(grossRows).reduce(
        (total, item) => total + item.count,
        0,
      ),
      period_revenue: netRevenueByCurrency(grossRows, refundRows),
    };
  }

  private countPartnerBookings(partnerId: string): Promise<number> {
    return this.bookingRepo
      .createQueryBuilder('booking')
      .where(this.partnerBookingScope('booking'), { partnerId })
      .getCount();
  }

  private async loadHotelStats(
    partnerId: string,
  ): Promise<PartnerHotelStatsDto> {
    const rows = await this.hotelRepo
      .createQueryBuilder('hotel')
      .select('hotel.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .where('hotel.partner_id = :partnerId', { partnerId })
      .groupBy('hotel.status')
      .getRawMany<{ status: string; count: string }>();

    const total = rows.reduce((sum, row) => sum + Number(row.count), 0);
    const active =
      rows.find((row) => row.status === HotelStatus.APPROVED)?.count ?? '0';

    return {
      total,
      active: Number(active),
      by_status: completeStatusCounts(rows, Object.values(HotelStatus)),
    };
  }

  private async loadBookingStats(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<PartnerBookingStatsDto> {
    const base = (): SelectQueryBuilder<BookingEntity> =>
      this.bookingRepo
        .createQueryBuilder('booking')
        .where(this.partnerBookingScope('booking'), { partnerId })
        .andWhere(
          'booking.created_at >= :start AND booking.created_at < :end',
          { start: period.start, end: period.endExclusive },
        );

    const byStatus = await base()
      .select('booking.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('booking.status')
      .getRawMany<{ status: string; count: string }>();

    const byDate = await base()
      .select(
        "to_char(booking.created_at AT TIME ZONE :timeZone, 'YYYY-MM-DD')",
        'date',
      )
      .addSelect('COUNT(*)', 'count')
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
      by_hotel: [],
    };
  }

  private async loadPaymentStats(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<PartnerPaymentStatsDto> {
    const base = (): SelectQueryBuilder<PaymentEntity> =>
      this.paymentRepo
        .createQueryBuilder('payment')
        .innerJoin('payment.booking', 'booking')
        .where(this.partnerBookingScope('booking'), { partnerId })
        .andWhere('payment.created_at >= :start AND payment.created_at < :end', {
          start: period.start,
          end: period.endExclusive,
        });

    const byStatus = await base()
      .select('payment.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('payment.status')
      .getRawMany<{ status: string; count: string }>();

    const byMethod = await base()
      .select('payment.payment_method', 'method')
      .addSelect('COUNT(*)', 'count')
      .groupBy('payment.payment_method')
      .getRawMany<{ method: string; count: string }>();

    const successfulRows = await this.loadGrossRevenueByCurrency(
      period,
      partnerId,
    );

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
    partnerId: string,
  ): Promise<CurrencyAggregateRow[]> {
    const qb = this.paymentRepo
      .createQueryBuilder('payment')
      .innerJoin('payment.booking', 'booking')
      .select('payment.currency', 'currency')
      .addSelect('SUM(payment.amount)', 'amount')
      .addSelect('COUNT(*)', 'count')
      .where(this.partnerBookingScope('booking'), { partnerId })
      .groupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<CurrencyAggregateRow>();
  }

  private loadRefundRevenueByCurrency(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<CurrencyAggregateRow[]> {
    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment')
      .innerJoin('payment.booking', 'booking')
      .select('payment.currency', 'currency')
      .addSelect('SUM(refund.amount)', 'amount')
      .where('refund.status IN (:...refundStatuses)', {
        refundStatuses: [...REFUND_RESERVED_STATUSES],
      })
      .andWhere(this.partnerBookingScope('booking'), { partnerId })
      .groupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<CurrencyAggregateRow>();
  }

  private async loadRevenueStats(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<PartnerRevenueStatsDto> {
    const [
      grossByCurrency,
      refundsByCurrency,
      grossByDate,
      refundsByDate,
      grossByMonth,
      refundsByMonth,
    ] = await Promise.all([
      this.loadGrossRevenueByCurrency(period, partnerId),
      this.loadRefundRevenueByCurrency(period, partnerId),
      this.loadPaymentTimeSeries(period, partnerId, 'YYYY-MM-DD'),
      this.loadRefundTimeSeries(period, partnerId, 'YYYY-MM-DD'),
      this.loadPaymentTimeSeries(period, partnerId, 'YYYY-MM'),
      this.loadRefundTimeSeries(period, partnerId, 'YYYY-MM'),
    ]);

    return {
      by_currency: netRevenueByCurrency(grossByCurrency, refundsByCurrency),
      by_date: netRevenueTimeSeries(grossByDate, refundsByDate).map((item) => ({
        date: item.date,
        amounts: item.amounts,
      })),
      by_month: netRevenueTimeSeries(grossByMonth, refundsByMonth).map(
        (item) => ({
          month: item.date,
          amounts: item.amounts,
        }),
      ),
      by_hotel: [],
    };
  }

  private loadPaymentTimeSeries(
    period: ResolvedDashboardPeriod,
    partnerId: string,
    pattern: string,
  ): Promise<TimeSeriesRow[]> {
    const qb = this.paymentRepo
      .createQueryBuilder('payment')
      .innerJoin('payment.booking', 'booking')
      .select(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
        'date',
      )
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(payment.amount)', 'amount')
      .where(this.partnerBookingScope('booking'), { partnerId })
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
    partnerId: string,
    pattern: string,
  ): Promise<TimeSeriesRow[]> {
    const qb = this.refundRepo
      .createQueryBuilder('refund')
      .innerJoin('refund.payment', 'payment')
      .innerJoin('payment.booking', 'booking')
      .select(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
        'date',
      )
      .addSelect('payment.currency', 'currency')
      .addSelect('SUM(refund.amount)', 'amount')
      .where('refund.status IN (:...refundStatuses)', {
        refundStatuses: [...REFUND_RESERVED_STATUSES],
      })
      .andWhere(this.partnerBookingScope('booking'), { partnerId })
      .setParameter('timeZone', period.timezone)
      .groupBy(
        `to_char(payment.paid_at AT TIME ZONE :timeZone, '${pattern}')`,
      )
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<TimeSeriesRow>();
  }

  private async loadRecentBookings(
    partnerId: string,
  ): Promise<RecentBookingDto[]> {
    const rows = await this.bookingRepo
      .createQueryBuilder('booking')
      .innerJoin('booking.customer', 'customer')
      .where(this.partnerBookingScope('booking'), { partnerId })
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

  private async loadHotelPerformance(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<HotelPerformanceDto[]> {
    const hotels = await this.hotelRepo.find({
      where: { partner_id: partnerId },
      select: { id: true, name: true },
      order: { name: 'ASC' },
    });

    if (hotels.length === 0) {
      return [];
    }

    const [bookingRows, grossRows, refundRows] = await Promise.all([
      this.loadHotelBookingCounts(period, partnerId),
      this.loadHotelRevenue(period, partnerId),
      this.loadHotelRefunds(period, partnerId),
    ]);

    const bookingsByHotel = new Map(
      bookingRows.map((row) => [row.hotel_id, Number(row.bookings ?? 0)]),
    );
    const revenueByHotel = netRevenueByHotel(grossRows, refundRows);

    return hotels.map((hotel) => ({
      hotel_id: hotel.id,
      hotel_name: hotel.name,
      bookings: bookingsByHotel.get(hotel.id) ?? 0,
      revenue: revenueByHotel.get(hotel.id) ?? [],
    }));
  }

  private loadHotelBookingCounts(
    period: ResolvedDashboardPeriod,
    partnerId: string,
  ): Promise<HotelBookingCountRow[]> {
    return this.bookingRepo
      .createQueryBuilder('booking')
      .innerJoin('booking.items', 'item')
      .innerJoin('item.room_type', 'room')
      .innerJoin('room.hotel', 'hotel')
      .select('hotel.id', 'hotel_id')
      .addSelect('COUNT(DISTINCT booking.id)', 'bookings')
      .where('hotel.partner_id = :partnerId', { partnerId })
      .andWhere('booking.created_at >= :start AND booking.created_at < :end', {
        start: period.start,
        end: period.endExclusive,
      })
      .groupBy('hotel.id')
      .getRawMany<HotelBookingCountRow>();
  }

  private loadHotelRevenue(
    period: ResolvedDashboardPeriod,
    partnerId: string,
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
      .where('hotel.partner_id = :partnerId', { partnerId })
      .groupBy('hotel.id')
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<HotelRevenueRow>();
  }

  private loadHotelRefunds(
    period: ResolvedDashboardPeriod,
    partnerId: string,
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
      .andWhere('hotel.partner_id = :partnerId', { partnerId })
      .groupBy('hotel.id')
      .addGroupBy('payment.currency');

    this.applyCapturedPaymentFilters(qb, period);

    return qb.getRawMany<HotelRevenueRow>();
  }
}
