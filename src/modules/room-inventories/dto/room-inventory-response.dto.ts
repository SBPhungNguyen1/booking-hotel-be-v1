import { ApiProperty } from '@nestjs/swagger';

import type { RoomInventoryEntity } from '../entities/room-inventory.entity.js';

export class RoomInventoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @ApiProperty({ example: '2026-12-10' })
  date!: string;

  @ApiProperty({ example: 10, minimum: 0 })
  total_rooms!: number;

  @ApiProperty({ example: 3, minimum: 0 })
  reserved_rooms!: number;

  @ApiProperty({ example: 7, minimum: 0 })
  available_rooms!: number;

  @ApiProperty({
    example: 7,
    minimum: 0,
    description: 'Available rooms, or 0 when the date is closed for sale.',
  })
  bookable_rooms!: number;

  @ApiProperty({ example: '1500000.00' })
  price_per_night!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: false })
  is_closed!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  created_at!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updated_at!: Date;

  static fromEntity(
    inventory: RoomInventoryEntity,
    currency: string,
  ): RoomInventoryResponseDto {
    const availableRooms = Math.max(
      0,
      inventory.total_rooms - inventory.reserved_rooms,
    );

    return {
      id: inventory.id,
      room_type_id: inventory.room_type_id,
      date: inventory.date,
      total_rooms: inventory.total_rooms,
      reserved_rooms: inventory.reserved_rooms,
      available_rooms: availableRooms,
      bookable_rooms: inventory.is_closed ? 0 : availableRooms,
      price_per_night: inventory.price_per_night,
      currency,
      is_closed: inventory.is_closed,
      created_at: inventory.created_at,
      updated_at: inventory.updated_at,
    };
  }
}
