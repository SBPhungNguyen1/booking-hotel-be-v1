import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const AMENITY_SORT_FIELDS = [
  'name_en',
  'name_vi',
  'slug',
  'created_at',
  'updated_at',
] as const;

export type AmenitySortField = (typeof AMENITY_SORT_FIELDS)[number];

export class QueryAmenityDto extends BaseListDto {
  // Matched with ILIKE '%value%' against name_en, name_vi and slug.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: '' })
  search?: string;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({
    example: '',
    format: 'uuid',
  })
  category_id?: string;

  @IsOptional()
  @IsIn([...AMENITY_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...AMENITY_SORT_FIELDS],
    default: '',
    description: 'Sort field; defaults to created_at',
  })
  sort?: AmenitySortField;

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  order?: 'ASC' | 'DESC';
}
