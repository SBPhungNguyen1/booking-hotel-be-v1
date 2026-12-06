import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class CancellationPolicyRuleInputDto {
  @ApiProperty({
    example: 24,
    minimum: 0,
    description:
      'Minimum number of hours before check-in for this rule. A 0-hour catch-all rule is required.',
  })
  @IsInt()
  @Min(0)
  hours_before_checkin!: number;

  @ApiProperty({
    example: 50,
    minimum: 0,
    maximum: 100,
    description: 'Percentage of the remaining captured amount to refund',
  })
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

export class CreateCancellationPolicyDto {
  @ApiProperty({ example: 'Standard cancellation policy', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({
    example: 'Free cancellation until 48 hours before check-in.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({
    example: true,
    description:
      'Activating this policy deactivates the previous one in the same transaction',
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({
    type: [CancellationPolicyRuleInputDto],
    description:
      'Ordered refund thresholds. A 0-hour catch-all rule is mandatory.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CancellationPolicyRuleInputDto)
  rules!: CancellationPolicyRuleInputDto[];
}
