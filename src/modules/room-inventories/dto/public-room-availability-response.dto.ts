import { ApiProperty } from '@nestjs/swagger';

export class PublicAvailabilityDayDto {
  @ApiProperty({ example: '2026-12-10' })
  date!: string;

  @ApiProperty({
    example: true,
    description: 'False when no inventory record exists for this date.',
  })
  has_inventory!: boolean;

  @ApiProperty({ example: false })
  is_closed!: boolean;

  @ApiProperty({
    example: 7,
    minimum: 0,
    description:
      'Rooms not yet reserved for this date, or 0 when no record exists.',
  })
  available_rooms!: number;

  @ApiProperty({
    example: 7,
    minimum: 0,
    description:
      'Rooms that can be booked, or 0 when the date is closed or has no inventory.',
  })
  bookable_rooms!: number;

  @ApiProperty({
    example: '1500000.00',
    nullable: true,
    description: 'Null when no inventory record exists for this date.',
  })
  price_per_night!: string | null;
}

export class PublicRoomAvailabilityResponseDto {
  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: '2026-12-10' })
  start_date!: string;

  @ApiProperty({ example: '2026-12-20' })
  end_date!: string;

  @ApiProperty({ type: [PublicAvailabilityDayDto] })
  items!: PublicAvailabilityDayDto[];
}
