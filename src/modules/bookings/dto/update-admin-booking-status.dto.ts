import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { BookingStatus } from '../../../common/enums/booking.enum.js';

// Only explicitly permitted administrative transitions are accepted here.
export const ADMIN_TARGET_STATUSES = [
  BookingStatus.CANCELLED,
  BookingStatus.COMPLETED,
] as const;

export class UpdateAdminBookingStatusDto {
  @IsIn([...ADMIN_TARGET_STATUSES], {
    message: i18nValidationMessage('validation.isIn'),
  })
  @ApiProperty({
    enum: [...ADMIN_TARGET_STATUSES],
    example: 'CANCELLED',
  })
  status!: (typeof ADMIN_TARGET_STATUSES)[number];

  @IsString()
  @IsNotEmpty({
    message: i18nValidationMessage('validation.booking.statusReason'),
  })
  @MaxLength(1000, {
    message: i18nValidationMessage('validation.booking.statusReason'),
  })
  @ApiProperty({
    example: 'Guest never arrived; releasing the reservation.',
    maxLength: 1000,
  })
  reason!: string;
}
