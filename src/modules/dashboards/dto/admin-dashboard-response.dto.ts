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

export class AdminOverviewDto {
  @ApiProperty({
    example: 1250,
    description:
      'All non-deleted user accounts. A user with several roles is counted once.',
  })
  total_users!: number;

  @ApiProperty({
    example: 1100,
    description: 'Users whose role set includes CUSTOMER.',
  })
  total_customers!: number;

  @ApiProperty({
    example: 45,
    description: 'Users whose role set includes PARTNER.',
  })
  total_partners!: number;

  @ApiProperty({ example: 120 })
  total_hotels!: number;

  @ApiProperty({ example: 3200, description: 'All bookings ever created.' })
  total_bookings!: number;

  @ApiProperty({
    example: 180,
    description: 'Bookings created inside the selected period.',
  })
  period_bookings!: number;

  @ApiProperty({
    example: 95,
    description:
      'Captured payments in the period: SUCCESS payments, excluding uncollected CASH.',
  })
  period_successful_payments!: number;

  @ApiProperty({
    type: [CurrencyAmountDto],
    description:
      'Collected revenue in the period, net of reserved refunds, per currency.',
  })
  period_revenue!: CurrencyAmountDto[];
}

export class AdminHotelStatsDto {
  @ApiProperty({ example: 120 })
  total!: number;

  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];
}

export class AdminBookingStatsDto {
  @ApiProperty({ example: 180 })
  total_in_period!: number;

  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];

  @ApiProperty({
    type: [DateCountDto],
    description: 'Daily booking counts, including days with zero bookings.',
  })
  by_date!: DateCountDto[];
}

export class AdminPaymentStatsDto {
  @ApiProperty({ type: [StatusCountDto] })
  by_status!: StatusCountDto[];

  @ApiProperty({ type: [MethodCountDto] })
  by_method!: MethodCountDto[];

  @ApiProperty({
    type: [CurrencyCountDto],
    description: 'Captured payment count per currency in the period.',
  })
  successful_by_currency!: CurrencyCountDto[];
}

export class AdminRevenueStatsDto {
  @ApiProperty({
    type: [CurrencyAmountDto],
    description: 'Net collected revenue per currency in the period.',
  })
  by_currency!: CurrencyAmountDto[];

  @ApiProperty({ type: [DailyRevenueDto] })
  by_date!: DailyRevenueDto[];

  @ApiProperty({ type: [MonthlyRevenueDto] })
  by_month!: MonthlyRevenueDto[];
}

export class AdminDashboardResponseDto {
  @ApiProperty({ type: DashboardPeriodDto })
  period!: DashboardPeriodDto;

  @ApiProperty({ type: AdminOverviewDto })
  overview!: AdminOverviewDto;

  @ApiProperty({ type: AdminHotelStatsDto })
  hotels!: AdminHotelStatsDto;

  @ApiProperty({ type: AdminBookingStatsDto })
  bookings!: AdminBookingStatsDto;

  @ApiProperty({ type: AdminPaymentStatsDto })
  payments!: AdminPaymentStatsDto;

  @ApiProperty({ type: AdminRevenueStatsDto })
  revenue!: AdminRevenueStatsDto;

  @ApiProperty({
    type: [RecentBookingDto],
    description: 'The 10 most recent bookings on the platform.',
  })
  recent_bookings!: RecentBookingDto[];

  @ApiProperty({
    type: [HotelPerformanceDto],
    description:
      'Top 10 hotels by bookings created in the period. Revenue is listed per currency and is never summed across currencies.',
  })
  top_hotels!: HotelPerformanceDto[];
}
