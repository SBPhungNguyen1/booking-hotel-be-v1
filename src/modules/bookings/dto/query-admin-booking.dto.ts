import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { QueryBookingDto } from './query-booking.dto.js';

export class QueryAdminBookingDto extends QueryBookingDto {
  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({ format: 'uuid' })
  customer_id?: string;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter bookings that contain an item of a room type in this hotel',
  })
  hotel_id?: string;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filter bookings belonging to hotels of this partner',
  })
  partner_id?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-01' })
  check_out_from?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-31' })
  check_out_to?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-01' })
  created_from?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-31' })
  created_to?: string;
}
