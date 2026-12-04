import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import {
  MAX_ROOM_INVENTORY_RANGE_DAYS,
  ROOM_INVENTORY_PRICE_PATTERN,
} from '../room-inventory.constants.js';

export class BulkCreateRoomInventoryDto {
  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.startDate'),
  })
  @ApiProperty({
    example: '2026-12-10',
    description: 'First date of the inclusive range (YYYY-MM-DD).',
  })
  start_date!: string;

  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.endDate'),
  })
  @ApiProperty({
    example: '2026-12-20',
    description:
      `Last date of the inclusive range (YYYY-MM-DD). The range cannot exceed ` +
      `${MAX_ROOM_INVENTORY_RANGE_DAYS} days.`,
  })
  end_date!: string;

  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.roomInventory.totalRooms'),
  })
  @Max(2147483647, {
    message: i18nValidationMessage('validation.roomInventory.totalRooms'),
  })
  @ApiProperty({
    example: 10,
    minimum: 0,
    description:
      'Sellable rooms for every date in the range. It cannot exceed the room type capacity.',
  })
  total_rooms!: number;

  @IsString()
  @Matches(ROOM_INVENTORY_PRICE_PATTERN, {
    message: i18nValidationMessage('validation.roomInventory.pricePerNight'),
  })
  @ApiProperty({
    example: '1500000.00',
    description:
      'Non-negative decimal string with at most 2 decimal places, in the room type currency.',
  })
  price_per_night!: string;

  @IsOptional()
  @IsBoolean({ message: i18nValidationMessage('validation.isBoolean') })
  @ApiPropertyOptional({ example: false, default: false })
  is_closed?: boolean;
}
