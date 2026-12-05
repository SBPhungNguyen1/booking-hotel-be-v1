import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

import { ReviewQueryDto } from './review-query.dto.js';

export class AdminReviewQueryDto extends ReviewQueryDto {
  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({ format: 'uuid' })
  hotel_id?: string;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({ format: 'uuid' })
  customer_id?: string;

  @IsOptional()
  @IsUUID('4')
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Keep reviews of hotels owned by this partner',
  })
  partner_id?: string;
}
