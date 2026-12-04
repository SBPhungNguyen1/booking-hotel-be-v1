import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsUrl,
  Min,
} from 'class-validator';

export class CreateHotelImageDto {
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: i18nValidationMessage('validation.hotel.imageUrl') },
  )
  @IsNotEmpty()
  @ApiProperty({ example: 'https://example.com/hotel-image.jpg' })
  image_url!: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'When true, replaces the current hotel thumbnail',
  })
  is_thumbnail?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @ApiPropertyOptional({ example: 0, minimum: 0, default: 0 })
  display_order?: number;
}
