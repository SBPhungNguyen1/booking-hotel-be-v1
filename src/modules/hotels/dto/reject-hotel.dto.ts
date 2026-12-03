import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RejectHotelDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    example:
      'Hotel description is incomplete and the address could not be verified.',
  })
  rejection_reason!: string;
}
