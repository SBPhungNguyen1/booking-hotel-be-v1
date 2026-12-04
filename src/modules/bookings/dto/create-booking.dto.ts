import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { IsCalendarDate } from '../../../common/validators/is-calendar-date.decorator.js';
import { CreateBookingItemDto } from '../../booking-items/dto/create-booking-item.dto.js';

// Digits, spaces, parentheses, dashes and an optional leading plus sign.
const PHONE_PATTERN = /^\+?[0-9()\-\s]{6,20}$/;

export class CreateBookingDto {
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

  @IsString()
  @IsNotEmpty({ message: i18nValidationMessage('validation.isNotEmpty') })
  @MaxLength(150, {
    message: i18nValidationMessage('validation.booking.guestName'),
  })
  @ApiProperty({ example: 'Nguyen Van A', maxLength: 150 })
  guest_name!: string;

  @IsEmail({}, { message: i18nValidationMessage('validation.isEmail') })
  @MaxLength(255, {
    message: i18nValidationMessage('validation.booking.guestEmail'),
  })
  @ApiProperty({ example: 'guest@example.com', maxLength: 255 })
  guest_email!: string;

  @IsString()
  @Matches(PHONE_PATTERN, {
    message: i18nValidationMessage('validation.booking.guestPhone'),
  })
  @MaxLength(20, {
    message: i18nValidationMessage('validation.booking.guestPhone'),
  })
  @ApiProperty({ example: '0901234567', maxLength: 20 })
  guest_phone!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000, {
    message: i18nValidationMessage('validation.booking.specialRequests'),
  })
  @ApiPropertyOptional({ example: 'Late check-in', maxLength: 2000 })
  special_requests?: string;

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
