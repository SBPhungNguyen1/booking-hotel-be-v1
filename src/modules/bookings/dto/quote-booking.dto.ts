import { ApiProperty } from '@nestjs/swagger';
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
import { CreateBookingItemDto } from '../../booking-items/dto/create-booking-item.dto.js';

// A quote describes what a booking would cost right now. It never reserves
// inventory and never accepts a price from the client.
export class QuoteBookingDto {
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

  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(1, { message: i18nValidationMessage('validation.booking.adults') })
  @Max(32767, { message: i18nValidationMessage('validation.booking.adults') })
  @ApiProperty({ example: 2, minimum: 1 })
  adults!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, { message: i18nValidationMessage('validation.booking.children') })
  @Max(32767, { message: i18nValidationMessage('validation.booking.children') })
  @ApiProperty({ example: 0, minimum: 0, default: 0, required: false })
  children?: number;

  @IsArray()
  @ArrayMinSize(1, {
    message: i18nValidationMessage('validation.booking.items'),
  })
  @ArrayUnique((item: CreateBookingItemDto) => item.room_type_id, {
    message: i18nValidationMessage('validation.booking.duplicateRoomType'),
  })
  @ValidateNested({ each: true })
  @Type(() => CreateBookingItemDto)
  @ApiProperty({ type: [CreateBookingItemDto] })
  items!: CreateBookingItemDto[];
}
