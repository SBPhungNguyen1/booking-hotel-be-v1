import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@bookinghotel.com' })
  @IsString()
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: '123' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiProperty({
    example: '1x00000000000000000000AA',
    description: 'Cloudflare Turnstile verification token',
  })
  @IsString()
  @IsNotEmpty()
  turnstileToken!: string;
}
