import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { i18nValidationMessage } from '@nestjs/i18n';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

// Only letter codes that fit the entity's char(3) column.
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;

export class CreateRoomDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @ApiProperty({ example: 'Deluxe Double Room', maxLength: 150 })
  name!: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'A spacious room with one double bed.',
    nullable: true,
  })
  description?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(32767)
  @ApiProperty({ example: 2, minimum: 1 })
  max_adults!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(32767)
  @ApiPropertyOptional({ example: 1, minimum: 0, default: 0 })
  max_children?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @ApiPropertyOptional({
    example: 'Double Bed',
    maxLength: 100,
    nullable: true,
  })
  bed_type?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999.99)
  @ApiPropertyOptional({
    example: 32.5,
    minimum: 0.01,
    maximum: 9999.99,
    nullable: true,
  })
  room_size?: number | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  @ApiProperty({ example: 10, minimum: 1 })
  total_rooms!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999.99)
  @ApiProperty({ example: 1500000, minimum: 0.01 })
  base_price!: number;

  @IsOptional()
  @IsString()
  @Matches(CURRENCY_PATTERN, {
    message: i18nValidationMessage('validation.room.currency'),
  })
  @ApiPropertyOptional({
    example: 'VND',
    minLength: 3,
    maxLength: 3,
    default: 'VND',
  })
  currency?: string;
}
