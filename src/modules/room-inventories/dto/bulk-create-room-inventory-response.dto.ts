import { ApiProperty } from '@nestjs/swagger';

import { RoomInventoryResponseDto } from './room-inventory-response.dto.js';

export class BulkCreateRoomInventoryResponseDto {
  @ApiProperty({ example: 11, minimum: 0 })
  created_count!: number;

  @ApiProperty({
    type: [RoomInventoryResponseDto],
    description:
      'Created (or restored) inventory records, ordered by date ascending.',
  })
  items!: RoomInventoryResponseDto[];
}
