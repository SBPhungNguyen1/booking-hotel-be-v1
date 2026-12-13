import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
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

  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<ProfileResponseDto> {
    const { old_password, new_password, confirm_password } = changePasswordDto;

    // Same rule and same error as registration.
    if (new_password !== confirm_password) {
      throw new BadRequestException(
        this.i18n.t('errors.auth.passwordsDoNotMatch'),
      );
    }

    // password_hash is select:false, so it is added explicitly. The whole row
    // is loaded because the caller gets the profile back after the update.
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .where('user.id = :id', { id: userId })
      .getOne();

    if (!user) {
      throw new NotFoundException(this.i18n.t('errors.profile.notFound'));
    }

    if (
      !user.password_hash ||
      !(await comparePassword(old_password, user.password_hash))
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.profile.incorrectOldPassword'),
      );
    }

    if (old_password === new_password) {
      throw new BadRequestException(
        this.i18n.t('errors.profile.samePassword'),
      );
    }

    user.password_hash = await hashPassword(new_password);

    const saved = await this.userRepo.save(user);

    return ProfileResponseDto.fromEntity(saved);
  }
}
