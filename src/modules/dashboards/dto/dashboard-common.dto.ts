import { ApiProperty } from '@nestjs/swagger';

export class DashboardPeriodDto {
  @ApiProperty({
    example: '2026-12-01',
    description: 'First calendar date of the period (inclusive).',
  })
  from!: string;

  @ApiProperty({
    example: '2026-12-31',
    description: 'Last calendar date of the period (inclusive).',
  })
  to!: string;

  @ApiProperty({
    example: 'Asia/Ho_Chi_Minh',
    description: 'Business timezone used for calendar-date grouping.',
  })
  timezone!: string;
}

export class CurrencyAmountDto {
  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({
    example: '12500000.00',
    description: 'Decimal amount with two fraction digits, as a string.',
  })
  amount!: string;
}

export class CurrencyCountDto {
  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '12' })
  count!: number;
}

export class StatusCountDto {
  @ApiProperty({ example: 'PENDING' })
  status!: string;

  @ApiProperty({ example: 24 })
  count!: number;
}

export class MethodCountDto {
  @ApiProperty({ example: 'CASH' })
  method!: string;

  @ApiProperty({ example: 7 })
  count!: number;
}

export class DateCountDto {
  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ example: 5 })
  count!: number;
}

export class DailyRevenueDto {
  @ApiProperty({ example: '2026-12-01' })
  date!: string;

  @ApiProperty({ type: [CurrencyAmountDto] })
  amounts!: CurrencyAmountDto[];
}

export class MonthlyRevenueDto {
  @ApiProperty({ example: '2026-12' })
  month!: string;

  @ApiProperty({ type: [CurrencyAmountDto] })
  amounts!: CurrencyAmountDto[];
}

export class HotelPerformanceDto {
  @ApiProperty({ format: 'uuid' })
  hotel_id!: string;

  @ApiProperty({ example: 'Sunrise Hotel' })
  hotel_name!: string;

  @ApiProperty({
    example: 32,
    description: 'Bookings created in the period that include this hotel.',
  })
  bookings!: number;

  @ApiProperty({
    type: [CurrencyAmountDto],
    description: 'Net collected revenue in the period, per currency.',
  })
  revenue!: CurrencyAmountDto[];
}

export class RecentBookingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'BK-2026-000123' })
  booking_code!: string;

  @ApiProperty({ example: 'CONFIRMED' })
  status!: string;

  @ApiProperty({
    example: 'SUCCESS',
    nullable: true,
    description:
      'Status of the latest successful payment, or of the latest attempt when none succeeded.',
  })
  payment_status!: string | null;

  @ApiProperty({ example: 'Nguyen Van A' })
  customer_name!: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  hotel_id!: string | null;

  @ApiProperty({ example: 'Sunrise Hotel', nullable: true })
  hotel_name!: string | null;

  @ApiProperty({ example: '2026-12-20' })
  check_in_date!: string;

  @ApiProperty({ example: '2026-12-22' })
  check_out_date!: string;

  @ApiProperty({ example: '2500000.00' })
  total_amount!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;
}
