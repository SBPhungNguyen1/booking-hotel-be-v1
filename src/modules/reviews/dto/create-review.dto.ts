import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const REVIEW_COMMENT_MAX_LENGTH = 2000;

export class CreateReviewDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Booking being reviewed. The hotel and customer are derived from it, never from the request.',
  })
  @IsUUID('4')
  booking_id!: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({
    example: 'Excellent hotel and friendly staff.',
    maxLength: REVIEW_COMMENT_MAX_LENGTH,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(REVIEW_COMMENT_MAX_LENGTH)
  comment?: string | null;
}
