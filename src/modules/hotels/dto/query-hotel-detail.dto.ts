import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

import { HOTEL_INCLUDE_VALUES, type HotelInclude } from './query-hotel.dto.js';

// Detail endpoints do not paginate, so they cannot reuse QueryHotelDto, whose
// page/limit fields are required.
export class QueryHotelDetailDto {
  @IsOptional()
  @IsIn([...HOTEL_INCLUDE_VALUES])
  @ApiPropertyOptional({
    enum: [...HOTEL_INCLUDE_VALUES],
    description: 'Related resources to include; `images` adds the image list',
  })
  include?: HotelInclude;
}
