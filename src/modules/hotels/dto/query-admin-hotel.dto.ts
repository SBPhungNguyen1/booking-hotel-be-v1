import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

import { HotelStatus } from '../../../common/enums/hotel-status.enum.js';
import { QueryHotelDto } from './query-hotel.dto.js';

export class QueryAdminHotelDto extends QueryHotelDto {
  @IsOptional()
  @IsEnum(HotelStatus)
  @ApiPropertyOptional({ enum: HotelStatus })
  status?: HotelStatus;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({ format: 'uuid' })
  partner_id?: string;
}
