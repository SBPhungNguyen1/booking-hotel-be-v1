import { ApiProperty } from '@nestjs/swagger';

export class AvailabilityNightDto {
  @ApiProperty({ example: '2026-12-10' })
  date!: string;

  @ApiProperty({ example: true })
  has_inventory!: boolean;

  @ApiProperty({ example: false })
  is_closed!: boolean;

  @ApiProperty({ example: 4 })
  available_rooms!: number;

  @ApiProperty({ example: '1500000.00', nullable: true })
  price_per_night!: string | null;

  @ApiProperty({ example: true })
  is_bookable!: boolean;
}

export class AvailabilityItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @ApiProperty({ example: 'Deluxe Room' })
  room_name!: string;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({ example: true })
  is_available!: boolean;

  @ApiProperty({
    example: 4,
    description: 'Smallest available room count across the requested nights',
  })
  available_rooms!: number;

  @ApiProperty({ type: [AvailabilityNightDto] })
  nights!: AvailabilityNightDto[];
}

export class AvailabilityCheckResponseDto {
  @ApiProperty({ format: 'uuid' })
  hotel_id!: string;

  @ApiProperty({ example: '2026-12-10' })
  check_in_date!: string;

  @ApiProperty({ example: '2026-12-13' })
  check_out_date!: string;

  @ApiProperty({ example: 3 })
  nights!: number;

  @ApiProperty({ example: 'VND' })
  currency!: string;

  @ApiProperty({ example: true })
  is_available!: boolean;

  @ApiProperty({ type: [AvailabilityItemResponseDto] })
  items!: AvailabilityItemResponseDto[];
}
