import { Injectable, NotFoundException } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserEntity } from '../users/entities/user.entity.js';
import { ProfileResponseDto } from './dto/profile-response.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

@Injectable()
export class ProfilesService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,

    private readonly i18n: I18nService,
  ) {}

  // The caller id always comes from the verified JWT. There is no lookup by a
  // client-supplied id, so a user can only ever read their own profile.
  private async findProfile(userId: string): Promise<UserEntity> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.profile.notFound'));
    }

    return user;
  }

  async findMe(userId: string): Promise<ProfileResponseDto> {
    const user = await this.findProfile(userId);

    return ProfileResponseDto.fromEntity(user);
  }

  async updateMe(
    userId: string,
    updateProfileDto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    const user = await this.findProfile(userId);

    // Field-by-field assignment instead of Object.assign keeps the writable
    // surface explicit even if the DTO ever grows a field by mistake.
    if (updateProfileDto.full_name !== undefined) {
      user.full_name = updateProfileDto.full_name;
    }

    if (updateProfileDto.phone !== undefined) {
      user.phone = updateProfileDto.phone;
    }

    if (updateProfileDto.avatar_url !== undefined) {
      user.avatar_url = updateProfileDto.avatar_url;
    }

    const saved = await this.userRepo.save(user);

    return ProfileResponseDto.fromEntity(saved);
  }
}
