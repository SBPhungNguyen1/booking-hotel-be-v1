import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'Internet', maxLength: 255 })
  name_en!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'Internet', maxLength: 255 })
  name_vi!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'internet', maxLength: 255 })
  slug!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'wifi', maxLength: 255 })
  icon!: string;

  @IsInt()
  @Min(0)
  @ApiProperty({ example: 0, minimum: 0 })
  display_order!: number;
}
