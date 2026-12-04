import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { ROOM_INVENTORY_PRICE_PATTERN } from '../room-inventory.constants.js';

export class CreateRoomInventoryDto {
  @IsCalendarDate({
    message: i18nValidationMessage('validation.roomInventory.date'),
  })
  @ApiProperty({
    example: '2026-12-10',
    description:
      'Inventory date in strict YYYY-MM-DD format. It is stored as a calendar date and is never shifted by a timezone.',
  })
  date!: string;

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
      'Sellable rooms for this room type on this date. It cannot exceed the room type capacity.',
  })
  total_rooms!: number;

  // Partners cannot create reservations. Sending 0 is allowed for clients
  // that echo the default; any other value is rejected.
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.roomInventory.reservedRooms'),
  })
  @Equals(0, {
    message: i18nValidationMessage('validation.roomInventory.reservedRooms'),
  })
  @ApiPropertyOptional({
    example: 0,
    minimum: 0,
    maximum: 0,
    default: 0,
    description:
      'Reserved rooms are managed by the booking flow. Partners may only send 0 or omit it.',
  })
  reserved_rooms?: number;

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
