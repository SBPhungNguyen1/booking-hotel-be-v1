import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateBookingItemDto {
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
  @ApiProperty({ example: 1, minimum: 1 })
  quantity!: number;

  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(1, { message: i18nValidationMessage('validation.bookingItem.adults') })
  @Max(32767, {
    message: i18nValidationMessage('validation.bookingItem.adults'),
  })
  @ApiProperty({ example: 2, minimum: 1 })
  adults!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.bookingItem.children'),
  })
  @Max(32767, {
    message: i18nValidationMessage('validation.bookingItem.children'),
  })
  @ApiProperty({ example: 0, minimum: 0, default: 0, required: false })
  children?: number;
}
