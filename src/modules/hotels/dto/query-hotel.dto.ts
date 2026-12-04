import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const HOTEL_SORT_FIELDS = [
  'name',
  'city',
  'district',
  'star_rating',
  'hotel_type',
  'price',
  'created_at',
  'updated_at',
] as const;

export type HotelSortField = (typeof HOTEL_SORT_FIELDS)[number];

export const HOTEL_INCLUDE_VALUES = ['images'] as const;

export type HotelInclude = (typeof HOTEL_INCLUDE_VALUES)[number];

// Accepts both ?amenity_ids=a,b and ?amenity_ids=a&amenity_ids=b.
function toArray({ value }: { value: unknown }): unknown {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return value;
}

export class QueryHotelDto extends BaseListDto {
  // Matched with ILIKE '%value%' against the hotel name.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'sunrise' })
  keyword?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Ho Chi Minh City' })
  city?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'District 1' })
  district?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'HOTEL' })
  hotel_type?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  star_rating?: number;

  @IsOptional()
  @Transform(toArray)
  @IsArray()
  @IsUUID('4', { each: true })
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'Hotel must provide every amenity in this list',
  })
  amenity_ids?: string[];

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  order?: 'ASC' | 'DESC';

  @IsOptional()
  @IsIn([...HOTEL_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...HOTEL_SORT_FIELDS],
    default: 'created_at',
    description:
      'Sort field; `price` sorts by the cheapest available night and requires stay dates',
  })
  sort_by: HotelSortField = 'created_at';

  @IsOptional()
  @IsIn([...HOTEL_INCLUDE_VALUES])
  @ApiPropertyOptional({
    enum: [...HOTEL_INCLUDE_VALUES],
    description: 'Related resources to include; `images` adds the image list',
  })
  include?: HotelInclude;
}
