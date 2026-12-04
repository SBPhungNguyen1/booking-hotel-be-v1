import { ApiProperty } from '@nestjs/swagger';

import type { BookingItemNightEntity } from '../entities/booking-item-night.entity.js';

export class BookingItemNightResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '2026-12-10' })
  stay_date!: string;

  @ApiProperty({ example: '1500000.00' })
  unit_price!: string;

  @ApiProperty({ example: 2, minimum: 1 })
  quantity!: number;

  @ApiProperty({ example: '3000000.00' })
  subtotal!: string;

  static fromEntity(night: BookingItemNightEntity): BookingItemNightResponseDto {
    return {
      id: night.id,
      stay_date: night.stay_date,
      unit_price: night.unit_price,
      quantity: night.quantity,
      subtotal: night.subtotal,
    };
  }
}
