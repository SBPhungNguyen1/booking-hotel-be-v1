import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const ROOM_SORT_FIELDS = [
  'name',
  'max_adults',
  'room_size',
  'total_rooms',
  'base_price',
  'created_at',
  'updated_at',
] as const;

export type RoomSortField = (typeof ROOM_SORT_FIELDS)[number];

function toBoolean({ value }: { value: unknown }): unknown {
  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  return value;
}

export class QueryRoomDto extends BaseListDto {
  // Matched with ILIKE '%value%' against the room type name.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'deluxe' })
  keyword?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  @ApiPropertyOptional({ example: true })
  is_active?: boolean;

  @IsOptional()
  @IsIn([...ROOM_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...ROOM_SORT_FIELDS],
    default: 'created_at',
    description: 'Sort field; defaults to created_at',
  })
  sort_by: RoomSortField = 'created_at';
}
