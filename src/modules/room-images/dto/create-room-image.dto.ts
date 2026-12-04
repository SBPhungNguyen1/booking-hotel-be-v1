import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsUrl, Min } from 'class-validator';

export class CreateRoomImageDto {
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: i18nValidationMessage('validation.roomImage.imageUrl') },
  )
  @IsNotEmpty({ message: i18nValidationMessage('validation.isNotEmpty') })
  @ApiProperty({ example: 'https://example.com/room-image.jpg' })
  image_url!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: i18nValidationMessage('validation.isInt') })
  @Min(0, {
    message: i18nValidationMessage('validation.roomImage.displayOrder'),
  })
  @ApiPropertyOptional({ example: 0, minimum: 0, default: 0 })
  display_order?: number;
}
