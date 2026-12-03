import { ApiProperty } from '@nestjs/swagger';
import type { HotelImageEntity } from '../entities/hotel-image.entity.js';

export class HotelImageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'https://example.com/hotel-image.jpg' })
  image_url!: string;

  @ApiProperty({ example: true })
  is_thumbnail!: boolean;

  @ApiProperty({ example: 0, minimum: 0 })
  display_order!: number;

  static fromEntity(image: HotelImageEntity): HotelImageResponseDto {
    return {
      id: image.id,
      image_url: image.image_url,
      is_thumbnail: image.is_thumbnail,
      display_order: image.display_order,
    };
  }
}
