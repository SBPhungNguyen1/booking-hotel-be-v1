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

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export class CreateHotelDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'Sunrise Hotel', maxLength: 255 })
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  @ApiProperty({ example: 'sunrise-hotel', maxLength: 300 })
  slug!: string;

  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    example: 'A comfortable hotel in the city centre',
    nullable: true,
  })
  description?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @ApiProperty({ example: 'HOTEL', maxLength: 50 })
  hotel_type!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5, nullable: true })
  star_rating?: number | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  @ApiProperty({ example: '123 Nguyen Hue', maxLength: 500 })
  address!: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  @ApiPropertyOptional({ example: 'Ben Nghe', maxLength: 150, nullable: true })
  ward?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  @ApiPropertyOptional({
    example: 'District 1',
    maxLength: 150,
    nullable: true,
  })
  district?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @ApiProperty({ example: 'Ho Chi Minh City', maxLength: 150 })
  city!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'Vietnam', maxLength: 100 })
  country!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 7 })
  @Min(-90)
  @Max(90)
  @ApiPropertyOptional({
    example: 10.7769,
    minimum: -90,
    maximum: 90,
    nullable: true,
  })
  latitude?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 7 })
  @Min(-180)
  @Max(180)
  @ApiPropertyOptional({
    example: 106.7009,
    minimum: -180,
    maximum: 180,
    nullable: true,
  })
  longitude?: number | null;

  @IsOptional()
  @Matches(TIME_PATTERN, {
    message: i18nValidationMessage('validation.hotel.checkInTime'),
  })
  @ApiPropertyOptional({ example: '14:00', nullable: true })
  check_in_time?: string | null;

  @IsOptional()
  @Matches(TIME_PATTERN, {
    message: i18nValidationMessage('validation.hotel.checkOutTime'),
  })
  @ApiPropertyOptional({ example: '12:00', nullable: true })
  check_out_time?: string | null;
}
