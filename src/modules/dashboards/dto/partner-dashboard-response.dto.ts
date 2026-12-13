import { ApiProperty } from '@nestjs/swagger';

import {
  CurrencyAmountDto,
  CurrencyCountDto,
  DailyRevenueDto,
  DashboardPeriodDto,
  DateCountDto,
  HotelPerformanceDto,
  MethodCountDto,
  MonthlyRevenueDto,
  RecentBookingDto,
  StatusCountDto,
} from './dashboard-common.dto.js';

export class PartnerOverviewDto {
  @ApiProperty({
    example: 4,
    description: "Hotels owned by the authenticated partner's profile.",
  })
  total_hotels!: number;

  @ApiProperty({
    example: 3,
    description: 'Owned hotels with status APPROVED.',
  })
  active_hotels!: number;

  @ApiProperty({ example: 420, description: 'All bookings of owned hotels.' })
  total_bookings!: number;

  @ApiProperty({
    example: 55,
    description: 'Owned-hotel bookings created in the selected period.',
  })
  period_bookings!: number;

  @ApiProperty({ example: 8 })
  pending_bookings!: number;

  @ApiProperty({ example: 30 })
  confirmed_bookings!: number;

  @ApiProperty({ example: 10 })
  completed_bookings!: number;

  @ApiProperty({ example: 7 })
  cancelled_bookings!: number;

  @ApiProperty({
    example: 42,
    description:
      'Captured payments in the period for owned hotels; uncollected CASH is excluded.',
  })
  period_successful_payments!: number;

  @ApiProperty({
    type: [CurrencyAmountDto],
    description:
      'Net collected revenue in the period from owned hotels, per currency.',
  })
  period_revenue!: CurrencyAmountDto[];
}

export class PartnerHotelStatsDto {
  @ApiProperty({ example: 4 })
  total!: number;

  @ApiProperty({ example: 3 })
  active!: number;

  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];
}

export class PartnerBookingStatsDto {
  @ApiProperty({ example: 55 })
  total_in_period!: number;

  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];

  @ApiProperty({
    type: [DateCountDto],
    description: 'Daily booking counts for owned hotels, zero-filled.',
  })
  by_date!: DateCountDto[];

  @ApiProperty({
    type: [HotelPerformanceDto],
    description: 'Booking counts per owned hotel in the period.',
  })
  by_hotel!: HotelPerformanceDto[];
}

export class PartnerPaymentStatsDto {
  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];

  @ApiProperty({ type: [MethodCountDto] })
  by_method!: MethodCountDto[];

  @ApiProperty({ type: [CurrencyCountDto] })
  successful_by_currency!: CurrencyCountDto[];
}

export class PartnerRevenueStatsDto {
  @ApiProperty({
    type: [CurrencyAmountDto],
    description: 'Net collected revenue per currency in the period.',
  })
  by_currency!: CurrencyAmountDto[];

  @ApiProperty({ type: [DailyRevenueDto] })
  by_date!: DailyRevenueDto[];

  @ApiProperty({ type: [MonthlyRevenueDto] })
  by_month!: MonthlyRevenueDto[];

  @ApiProperty({
    type: [HotelPerformanceDto],
    description: 'Net collected revenue per owned hotel in the period.',
  })
  by_hotel!: HotelPerformanceDto[];
}

export class PartnerDashboardResponseDto {
  @ApiProperty({ type: DashboardPeriodDto })
  period!: DashboardPeriodDto;

  @ApiProperty({ type: PartnerOverviewDto })
  overview!: PartnerOverviewDto;

  @ApiProperty({ type: PartnerHotelStatsDto })
  hotels!: PartnerHotelStatsDto;

  @ApiProperty({ type: PartnerBookingStatsDto })
  bookings!: PartnerBookingStatsDto;

  @ApiProperty({ type: PartnerPaymentStatsDto })
  payments!: PartnerPaymentStatsDto;

  @ApiProperty({ type: PartnerRevenueStatsDto })
  revenue!: PartnerRevenueStatsDto;

  @ApiProperty({
    type: [RecentBookingDto],
    description: 'The 10 most recent bookings of the partner hotels.',
  })
  recent_bookings!: RecentBookingDto[];

  @ApiProperty({
    type: [HotelPerformanceDto],
    description:
      'Top 10 owned hotels by bookings created in the period, with net revenue per currency.',
  })
  top_hotels!: HotelPerformanceDto[];
}
