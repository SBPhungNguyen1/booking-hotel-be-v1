import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';
import { BookingStatus } from '../../../common/enums/booking.enum.js';
import { PaymentStatus } from '../../../common/enums/payment.enum.js';
import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';

export const BOOKING_SORT_FIELDS = [
  'created_at',
  'check_in_date',
  'check_out_date',
  'status',
  'total_amount',
] as const;

export type BookingSortField = (typeof BOOKING_SORT_FIELDS)[number];

export class QueryBookingDto extends BaseListDto {
  @IsOptional()
  @IsEnum(BookingStatus)
  @ApiPropertyOptional({ enum: BookingStatus })
  status?: BookingStatus;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @ApiPropertyOptional({ example: 'BK-A1B2C3D4' })
  booking_code?: string;

  @IsOptional()
  @IsEnum(PaymentStatus)
  @ApiPropertyOptional({
    enum: PaymentStatus,
    description: 'Keep bookings that have a payment attempt with this status',
  })
  payment_status?: PaymentStatus;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-01' })
  check_in_from?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-31' })
  check_in_to?: string;

  @IsOptional()
  @IsIn([...BOOKING_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...BOOKING_SORT_FIELDS],
    default: 'created_at',
  })
  sort_by: BookingSortField = 'created_at';
}
