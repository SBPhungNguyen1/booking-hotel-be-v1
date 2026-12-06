import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class CreateCancellationPolicyRuleDto {
  @ApiProperty({ example: 24, minimum: 0 })
  @IsInt()
  @Min(0)
  hours_before_checkin!: number;

  @ApiProperty({ example: 50, minimum: 0, maximum: 100 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  refund_percentage!: number;

  @ApiPropertyOptional({ example: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  display_order?: number;
}
