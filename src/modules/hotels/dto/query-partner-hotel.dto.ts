import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { HotelStatus } from '../../../common/enums/hotel-status.enum.js';
import { QueryHotelDto } from './query-hotel.dto.js';

export class QueryPartnerHotelDto extends QueryHotelDto {
  @IsOptional()
  @IsEnum(HotelStatus)
  @ApiPropertyOptional({ enum: HotelStatus })
  status?: HotelStatus;
}
