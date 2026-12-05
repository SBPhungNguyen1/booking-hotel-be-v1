import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { REVIEW_COMMENT_MAX_LENGTH } from './create-review.dto.js';

// booking_id, customer_id, hotel_id, partner_reply and replied_at are
// intentionally absent: they are immutable or owned by the partner workflow.
export class UpdateReviewDto {
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({
    example: 'Great location, average breakfast.',
    maxLength: REVIEW_COMMENT_MAX_LENGTH,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(REVIEW_COMMENT_MAX_LENGTH)
  comment?: string | null;
}
