import { ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';

// The same shape used for guest phone numbers elsewhere in the project.
const PHONE_PATTERN = /^\+?[0-9()\-\s]{6,20}$/;

// Only the personal fields a user is allowed to change about themselves.
// Identity, email, verification state, account state, roles and timestamps are
// deliberately absent, so the global whitelist pipe rejects them as unknown
// properties instead of silently ignoring them.
export class UpdateProfileDto {
  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.isString') })
  @IsNotEmpty({ message: i18nValidationMessage('validation.profile.fullName') })
  @MaxLength(100, {
    message: i18nValidationMessage('validation.profile.fullName'),
  })
  @ApiPropertyOptional({ example: 'John Doe', maxLength: 100 })
  full_name?: string;

  @IsOptional()
  @IsString({ message: i18nValidationMessage('validation.isString') })
  @Matches(PHONE_PATTERN, {
    message: i18nValidationMessage('validation.profile.phone'),
  })
  @MaxLength(20, {
    message: i18nValidationMessage('validation.profile.phone'),
  })
  @ApiPropertyOptional({ example: '0901234567', maxLength: 20 })
  phone?: string | null;

  @IsOptional()
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: i18nValidationMessage('validation.profile.avatarUrl') },
  )
  @ApiPropertyOptional({
    example: 'https://ik.imagekit.io/your_imagekit_id/booking-hotel/avatars/example.jpg',
  })
  avatar_url?: string | null;
}
