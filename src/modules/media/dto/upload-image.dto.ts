import { ApiProperty } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { IsEnum } from 'class-validator';

import { MediaPurpose } from '../enums/media-purpose.enum.js';

export class UploadImageDto {
  @IsEnum(MediaPurpose, {
    message: i18nValidationMessage('validation.media.purpose'),
  })
  @ApiProperty({
    enum: MediaPurpose,
    example: MediaPurpose.AVATAR,
    description:
      'AVATAR is open to any authenticated user. HOTEL_IMAGE and ROOM_IMAGE ' +
      'require the PARTNER or ADMIN role.',
  })
  purpose!: MediaPurpose;
}
