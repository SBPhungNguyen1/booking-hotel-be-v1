import { i18nValidationMessage } from '@nestjs/i18n';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

// The same policy RegisterDto applies: any non-empty string from 3 to 72
// characters (bcrypt ignores bytes past 72). The two fields are compared in
// the service so the error is translated like the registration error.
export class ChangePasswordDto {
  @IsString({
    message: i18nValidationMessage('validation.profile.oldPassword'),
  })
  @IsNotEmpty({
    message: i18nValidationMessage('validation.profile.oldPassword'),
  })
  @MaxLength(72, {
    message: i18nValidationMessage('validation.profile.oldPassword'),
  })
  @ApiProperty({ example: 'CurrentPassword123!', maxLength: 72 })
  old_password!: string;

  @IsString({
    message: i18nValidationMessage('validation.profile.newPassword'),
  })
  @MinLength(3, {
    message: i18nValidationMessage('validation.profile.newPassword'),
  })
  @MaxLength(72, {
    message: i18nValidationMessage('validation.profile.newPassword'),
  })
  @ApiProperty({
    example: 'NewPassword123!',
    minLength: 3,
    maxLength: 72,
  })
  new_password!: string;

  @IsString({
    message: i18nValidationMessage('validation.profile.confirmPassword'),
  })
  @MinLength(3, {
    message: i18nValidationMessage('validation.profile.confirmPassword'),
  })
  @MaxLength(72, {
    message: i18nValidationMessage('validation.profile.confirmPassword'),
  })
  @ApiProperty({
    example: 'NewPassword123!',
    minLength: 3,
    maxLength: 72,
  })
  confirm_password!: string;
}
