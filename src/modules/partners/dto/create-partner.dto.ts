import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreatePartnerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({ example: 'Sunrise Hotel', maxLength: 255 })
  business_name!: string;

  // Nullable on the entity, so the API does not require it.
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @ApiPropertyOptional({
    example: '0901234567',
    maxLength: 20,
    nullable: true,
  })
  business_phone?: string;

  @IsOptional()
  @IsString()
  @IsEmail()
  @MaxLength(255)
  @ApiPropertyOptional({
    example: 'contact@sunrisehotel.com',
    maxLength: 255,
    nullable: true,
  })
  business_email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  @ApiPropertyOptional({
    example: '0312345678',
    maxLength: 50,
    nullable: true,
  })
  tax_code?: string;
}
