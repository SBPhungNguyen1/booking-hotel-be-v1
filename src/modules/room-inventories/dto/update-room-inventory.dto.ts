import { ApiPropertyOptional } from '@nestjs/swagger';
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

import { ROOM_INVENTORY_PRICE_PATTERN } from '../room-inventory.constants.js';

// Deliberately does not extend CreateRoomInventoryDto: date, room_type_id and
// reserved_rooms are immutable through Partner updates.
export class UpdateRoomInventoryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.roomInventory.totalRooms'),
  })
  @Max(2147483647, {
    message: i18nValidationMessage('validation.roomInventory.totalRooms'),
  })
  @ApiPropertyOptional({
    example: 8,
    minimum: 0,
    description:
      'Sellable rooms for this date. It must be at least reserved_rooms and cannot exceed the room type capacity.',
  })
  total_rooms?: number;

  @IsOptional()
  @IsString()
  @Matches(ROOM_INVENTORY_PRICE_PATTERN, {
    message: i18nValidationMessage('validation.roomInventory.pricePerNight'),
  })
  @ApiPropertyOptional({
    example: '1700000.00',
    description:
      'Non-negative decimal string with at most 2 decimal places, in the room type currency.',
  })
  price_per_night?: string;

  @IsOptional()
  @IsBoolean({ message: i18nValidationMessage('validation.isBoolean') })
  @ApiPropertyOptional({ example: true })
  is_closed?: boolean;
}
