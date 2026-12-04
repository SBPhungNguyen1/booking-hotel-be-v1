import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

import { QueryBookingDto } from './query-booking.dto.js';

export class QueryPartnerBookingDto extends QueryBookingDto {
  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Restrict to one of the partner hotels. The hotel must belong to the partner.',
  })
  hotel_id?: string;
}
