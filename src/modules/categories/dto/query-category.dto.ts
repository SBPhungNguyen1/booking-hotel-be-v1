import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const CATEGORY_SORT_FIELDS = [
  'display_order',
  'name_en',
  'name_vi',
  'slug',
  'created_at',
  'updated_at',
] as const;

export type CategorySortField = (typeof CATEGORY_SORT_FIELDS)[number];

export class QueryCategoryDto extends BaseListDto {
  // Matched with ILIKE '%value%' against name_en, name_vi and slug.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'internet' })
  search?: string;

  @IsOptional()
  @IsIn([...CATEGORY_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...CATEGORY_SORT_FIELDS],
    default: 'display_order',
    description: 'Sort field; defaults to display_order',
  })
  sort?: CategorySortField;

  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'ASC' })
  order?: 'ASC' | 'DESC';
}
