import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ConfirmRefundDto {
  @ApiPropertyOptional({
    example: 'CASH-2026-000123',
    maxLength: 255,
    description:
      'Manual payout reference recorded with the administrator confirmation.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  manual_reference?: string;
}
