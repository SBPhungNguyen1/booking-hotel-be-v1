import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export const REVIEW_REPLY_MAX_LENGTH = 2000;

export class ReviewReplyDto {
  @ApiProperty({
    example: 'Thank you for your feedback. We are glad you enjoyed your stay.',
    maxLength: REVIEW_REPLY_MAX_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(REVIEW_REPLY_MAX_LENGTH)
  partner_reply!: string;
}
