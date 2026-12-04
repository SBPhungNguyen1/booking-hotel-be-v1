import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';

export class AvailabilityItemDto {
  @IsUUID('4', { message: i18nValidationMessage('validation.isUUID') })
  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(1, {
    message: i18nValidationMessage('validation.bookingItem.quantity'),
  })
  @Max(32767, {
    message: i18nValidationMessage('validation.bookingItem.quantity'),
  })
  @ApiProperty({ example: 2, minimum: 1 })
  quantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(1, { message: i18nValidationMessage('validation.bookingItem.adults') })
  @Max(32767, {
    message: i18nValidationMessage('validation.bookingItem.adults'),
  })
  @ApiPropertyOptional({ example: 2, minimum: 1 })
  adults?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, { message: i18nValidationMessage('validation.bookingItem.children') })
  @Max(32767, {
    message: i18nValidationMessage('validation.bookingItem.children'),
  })
  @ApiPropertyOptional({ example: 0, minimum: 0 })
  children?: number;
}

export class CheckAvailabilityDto {
  @IsUUID('4', { message: i18nValidationMessage('validation.isUUID') })
  @ApiProperty({ format: 'uuid' })
  hotel_id!: string;

  @IsCalendarDate({
    message: i18nValidationMessage('validation.booking.checkInDate'),
  })
  @ApiProperty({ example: '2026-12-10' })
  check_in_date!: string;

  @IsCalendarDate({
    message: i18nValidationMessage('validation.booking.checkOutDate'),
  })
  @ApiProperty({ example: '2026-12-13' })
  check_out_date!: string;

  @IsArray()
  @ArrayMinSize(1, {
    message: i18nValidationMessage('validation.booking.items'),
  })
  @ArrayUnique((item: AvailabilityItemDto) => item.room_type_id, {
    message: i18nValidationMessage('validation.booking.duplicateRoomType'),
  })
  @ValidateNested({ each: true })
  @Type(() => AvailabilityItemDto)
  @ApiProperty({ type: [AvailabilityItemDto] })
  items!: AvailabilityItemDto[];
}
