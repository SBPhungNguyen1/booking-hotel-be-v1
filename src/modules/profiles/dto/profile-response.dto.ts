import { ApiProperty } from '@nestjs/swagger';
import type { UserEntity } from '../../users/entities/user.entity.js';

// A deliberately narrow projection of UserEntity. password_hash, refresh
// tokens, verification internals and roles never reach a personal profile
// response, even though password_hash is already excluded at the column level.
export class ProfileResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'john.doe@gmail.com' })
  email!: string;

  @ApiProperty({ example: 'John Doe' })
  full_name!: string;

  @ApiProperty({ example: '0901234567', nullable: true })
  phone!: string | null;

  @ApiProperty({
    example:
      'https://ik.imagekit.io/your_imagekit_id/booking-hotel/avatars/example.jpg',
    nullable: true,
  })
  avatar_url!: string | null;

  @ApiProperty({ example: true })
  is_email_verified!: boolean;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  created_at!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  updated_at!: Date;

  static fromEntity(user: UserEntity): ProfileResponseDto {
    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone ?? null,
      avatar_url: user.avatar_url ?? null,
      is_email_verified: user.is_email_verified,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }
}
