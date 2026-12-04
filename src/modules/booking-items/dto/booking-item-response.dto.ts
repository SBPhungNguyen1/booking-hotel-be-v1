import { ApiProperty } from '@nestjs/swagger';

import { BookingItemNightResponseDto } from '../../booking-item-nights/dto/booking-item-night-response.dto.js';
import type { BookingItemEntity } from '../entities/booking-item.entity.js';

export class BookingItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @ApiProperty({ example: 'Deluxe Double Room' })
  room_name_snapshot!: string;

  @ApiProperty({ example: 2, minimum: 1 })
  quantity!: number;

  @ApiProperty({ example: 4, minimum: 1 })
  adults!: number;

  @ApiProperty({ example: 1, minimum: 0 })
  children!: number;

  @ApiProperty({
    example: '1500000.00',
    description:
      'Reference nightly price per room: the price of the first occupied night (check-in night). ' +
      'The authoritative total is item.subtotal, which sums all nightly snapshots.',
  })
  unit_price_snapshot!: string;

  @ApiProperty({
    example: '4500000.00',
    description: 'SUM(booking_item_nights.subtotal) for this item.',
  })
  subtotal!: string;

  @ApiProperty({ type: [BookingItemNightResponseDto] })
  nights!: BookingItemNightResponseDto[];

  static fromEntity(
    item: BookingItemEntity,
    nights?: BookingItemNightResponseDto[],
  ): BookingItemResponseDto {
    const nightDtos = (
      nights ??
      (item.nights ?? []).map((night) =>
        BookingItemNightResponseDto.fromEntity(night),
      )
    ).sort((left, right) => left.stay_date.localeCompare(right.stay_date));

    return {
      id: item.id,
      room_type_id: item.room_type_id,
      room_name_snapshot: item.room_name_snapshot,
      quantity: item.quantity,
      adults: item.adults,
      children: item.children,
      unit_price_snapshot: item.unit_price_snapshot,
      subtotal: item.subtotal,
      nights: nightDtos,
    };
  }
}
