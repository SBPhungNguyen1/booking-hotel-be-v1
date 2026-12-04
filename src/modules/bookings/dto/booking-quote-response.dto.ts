import { ApiProperty } from '@nestjs/swagger';

export class QuoteNightDto {
  @ApiProperty({ example: '2026-12-10' })
  stay_date!: string;

  @ApiProperty({ example: '1500000.00', nullable: true })
  unit_price!: string | null;

  @ApiProperty({ example: '3000000.00', nullable: true })
  subtotal!: string | null;

  @ApiProperty({ example: true })
  has_inventory!: boolean;

  @ApiProperty({ example: false })
  is_closed!: boolean;

  @ApiProperty({ example: 4 })
  available_rooms!: number;
}

export class QuoteItemDto {
  @ApiProperty({ format: 'uuid' })
  room_type_id!: string;

  @ApiProperty({ example: 'Deluxe Room' })
  room_name!: string;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({ example: 2 })
  adults!: number;

  @ApiProperty({ example: 0 })
  children!: number;

  @ApiProperty({ example: true })
  is_available!: boolean;

  @ApiProperty({ type: [QuoteNightDto] })
  nights!: QuoteNightDto[];

  @ApiProperty({ example: '6000000.00' })
  subtotal!: string;
}

export class BookingQuoteResponseDto {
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

  @ApiProperty({
    example: true,
    description:
      'True only when every requested night has enough open inventory. A quote never reserves rooms.',
  })
  is_available!: boolean;

  @ApiProperty({ type: [QuoteItemDto] })
  items!: QuoteItemDto[];

  @ApiProperty({ example: '6000000.00' })
  subtotal!: string;

  @ApiProperty({ example: '0.00' })
  discount_amount!: string;

  @ApiProperty({ example: '6000000.00' })
  total_amount!: string;
}
