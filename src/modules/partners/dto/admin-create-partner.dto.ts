import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

import { CreatePartnerDto } from './create-partner.dto.js';

export class AdminCreatePartnerDto extends CreatePartnerDto {
  @IsUUID('4')
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    format: 'uuid',
  })
  user_id!: string;
}
