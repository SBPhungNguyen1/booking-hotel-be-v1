import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class UpdateHotelAmenitiesDto {
  @IsArray()
  @ArrayUnique({ message: 'amenity_ids must not contain duplicates' })
  @IsUUID('4', { each: true })
  @ApiProperty({
    type: [String],
    format: 'uuid',
    example: [
      '550e8400-e29b-41d4-a716-446655440000',
      '550e8400-e29b-41d4-a716-446655440001',
    ],
  })
  amenity_ids!: string[];
}
