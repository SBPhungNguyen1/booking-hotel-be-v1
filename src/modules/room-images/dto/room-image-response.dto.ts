import { ApiProperty } from '@nestjs/swagger';

import type { RoomImageEntity } from '../entities/room-image.entity.js';

export class RoomImageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'https://example.com/room-image.jpg' })
  image_url!: string;

  @ApiProperty({ example: 0, minimum: 0 })
  display_order!: number;

  static fromEntity(image: RoomImageEntity): RoomImageResponseDto {
    return {
      id: image.id,
      image_url: image.image_url,
      display_order: image.display_order,
    };
  }
}
