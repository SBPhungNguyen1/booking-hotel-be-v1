import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, Min } from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { QueryHotelDto } from './query-hotel.dto.js';

// Extends the existing hotel filters with stay requirements. When stay dates
// are supplied, results are limited to hotels with at least one active room
// type that can host the whole stay and the requested occupancy.
export class SearchHotelsDto extends QueryHotelDto {
  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-10' })
  check_in_date?: string;

  @IsOptional()
  @IsCalendarDate()
  @ApiPropertyOptional({ example: '2026-12-13' })
  check_out_date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({ example: 2, minimum: 1 })
  adults?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @ApiPropertyOptional({ example: 0, minimum: 0 })
  children?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({
    example: 1,
    minimum: 1,
    description: 'Number of rooms required for the stay',
  })
  rooms?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @ApiPropertyOptional({
    example: 500000,
    minimum: 0,
    description: 'Minimum nightly price in the hotel currency',
  })
  min_price?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @ApiPropertyOptional({
    example: 5000000,
    minimum: 0,
    description: 'Maximum nightly price in the hotel currency',
  })
  max_price?: number;
}
