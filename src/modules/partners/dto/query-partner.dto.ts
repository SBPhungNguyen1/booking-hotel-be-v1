import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

import { BaseListDto } from '../../../common/base/dto/base-list.dto.js';

export class QueryPartnerDto extends BaseListDto {
  // Matched with ILIKE '%value%' in PartnersService, so a partial value is valid.
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'Sunrise' })
  business_name?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: 'hotel.com' })
  business_email?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: '0901' })
  business_phone?: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({ example: '0312' })
  tax_code?: string;
}
