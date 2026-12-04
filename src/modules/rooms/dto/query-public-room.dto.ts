import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { QueryRoomDto } from './query-room.dto.js';

export const PUBLIC_ROOM_SORT_FIELDS = [
  'base_price',
  'room_size',
  'max_adults',
  'created_at',
] as const;

export type PublicRoomSortField = (typeof PUBLIC_ROOM_SORT_FIELDS)[number];

export class QueryPublicRoomDto extends QueryRoomDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32767)
  @ApiPropertyOptional({ example: 2, minimum: 1 })
  max_adults?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(32767)
  @ApiPropertyOptional({ example: 1, minimum: 0 })
  max_children?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @ApiPropertyOptional({ example: 'Double Bed', maxLength: 100 })
  bed_type?: string;
}
