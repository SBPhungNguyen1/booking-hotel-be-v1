import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export const REVIEW_SORT_FIELDS = ['created_at', 'rating'] as const;

export type ReviewSortField = (typeof REVIEW_SORT_FIELDS)[number];

export class ReviewQueryDto extends BaseListDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 5 })
  rating?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @ApiPropertyOptional({
    example: 'staff',
    description: 'Case-insensitive search in the review comment',
  })
  search?: string;

  @IsOptional()
  @IsIn([...REVIEW_SORT_FIELDS])
  @ApiPropertyOptional({
    enum: [...REVIEW_SORT_FIELDS],
    default: 'created_at',
  })
  sort_by: ReviewSortField = 'created_at';
}
