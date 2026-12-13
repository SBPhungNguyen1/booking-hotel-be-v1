import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import {
  comparePassword,
  hashPassword,
} from '../../common/utils/password.util.js';
import { UserEntity } from '../users/entities/user.entity.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ProfilesService } from './profiles.service.js';

// The real bcrypt calls are slow and are not under test here.
vi.mock('../../common/utils/password.util.js', () => ({
  hashPassword: vi.fn(),
  comparePassword: vi.fn(),
}));

const USER_ID = 'user-1';

const CHANGE_PASSWORD: ChangePasswordDto = {
  old_password: 'CurrentPassword123!',
  new_password: 'NewPassword123!',
  confirm_password: 'NewPassword123!',
};

const makeUser = (overrides: Partial<UserEntity> = {}): UserEntity =>
  ({
    id: USER_ID,
    email: 'john.doe@gmail.com',
    password_hash: 'super-secret-hash',
    full_name: 'John Doe',
    phone: '0901234567',
    avatar_url: 'https://example.com/avatar.jpg',
    is_email_verified: true,
    is_active: true,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as UserEntity;

describe('ProfilesService', () => {
  let service: ProfilesService;

  const queryBuilder = {
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn(),
  };

  const userRepo = {
    findOne: vi.fn(),
    save: vi.fn(),
    createQueryBuilder: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    queryBuilder.addSelect.mockReturnThis();
    queryBuilder.where.mockReturnThis();
    userRepo.createQueryBuilder.mockReturnValue(queryBuilder);
    queryBuilder.getOne.mockResolvedValue(makeUser());
    userRepo.findOne.mockResolvedValue(makeUser());
    userRepo.save.mockImplementation(async (user: UserEntity) => user);
    vi.mocked(comparePassword).mockResolvedValue(true);
    vi.mocked(hashPassword).mockResolvedValue('new-secret-hash');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfilesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        { provide: getRepositoryToken(UserEntity), useValue: userRepo },
      ],
    }).compile();

    service = module.get<ProfilesService>(ProfilesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findMe', () => {
    it('returns the profile of the authenticated user only', async () => {
      const result = await service.findMe(USER_ID);

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
      });
      expect(result).toEqual({
        id: USER_ID,
        email: 'john.doe@gmail.com',
        full_name: 'John Doe',
        phone: '0901234567',
        avatar_url: 'https://example.com/avatar.jpg',
        is_email_verified: true,
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-01T00:00:00.000Z'),
      });
    });

    it('never exposes the password hash or other sensitive fields', async () => {
      const result = await service.findMe(USER_ID);

      expect(result).not.toHaveProperty('password_hash');
      expect(result).not.toHaveProperty('is_active');
      expect(result).not.toHaveProperty('deleted_at');
      expect(result).not.toHaveProperty('tokens');
      expect(JSON.stringify(result)).not.toContain('super-secret-hash');
    });

    it('returns not found when the authenticated user no longer exists', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.findMe(USER_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('updateMe', () => {
    it('updates the full name of the authenticated user', async () => {
      const result = await service.updateMe(USER_ID, {
        full_name: 'Jane Doe',
      });

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
      });
      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: USER_ID, full_name: 'Jane Doe' }),
      );
      expect(result.full_name).toBe('Jane Doe');
    });

    it('updates the phone of the authenticated user', async () => {
      const result = await service.updateMe(USER_ID, { phone: '0912345678' });

      expect(result.phone).toBe('0912345678');
    });

    it('updates the avatar URL of the authenticated user', async () => {
      const avatarUrl =
        'https://ik.imagekit.io/your_imagekit_id/booking-hotel/avatars/a.jpg';

      const result = await service.updateMe(USER_ID, { avatar_url: avatarUrl });

      expect(result.avatar_url).toBe(avatarUrl);
    });

    it('applies a partial update without touching other fields', async () => {
      await service.updateMe(USER_ID, { phone: '0912345678' });

      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: 'John Doe',
          phone: '0912345678',
          avatar_url: 'https://example.com/avatar.jpg',
          email: 'john.doe@gmail.com',
        }),
      );
    });

    it("ignores identifiers that try to target another user's profile", async () => {
      const payload = {
        id: 'someone-else',
        sub: 'someone-else',
        full_name: 'Injected Name',
      } as unknown as UpdateProfileDto;

      await service.updateMe(USER_ID, payload);

      expect(userRepo.findOne).toHaveBeenCalledTimes(1);
      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
      });
      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: USER_ID, full_name: 'Injected Name' }),
      );
    });

    it('does not allow protected fields to be changed', async () => {
      const payload = {
        full_name: 'John Doe',
        email: 'attacker@example.com',
        is_active: false,
        is_email_verified: false,
        password_hash: 'attacker-hash',
        roles: [],
      } as unknown as UpdateProfileDto;

      const result = await service.updateMe(USER_ID, payload);

      const saved = userRepo.save.mock.calls[0]?.[0] as UserEntity;

      expect(saved.email).toBe('john.doe@gmail.com');
      expect(saved.is_active).toBe(true);
      expect(saved.is_email_verified).toBe(true);
      expect(saved.password_hash).toBe('super-secret-hash');
      expect(result).not.toHaveProperty('password_hash');
    });

    it('returns not found when the authenticated user no longer exists', async () => {
      userRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.updateMe(USER_ID, { full_name: 'Jane Doe' }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(userRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    it('changes the password of the authenticated user', async () => {
      const result = await service.changePassword(USER_ID, CHANGE_PASSWORD);

      expect(vi.mocked(comparePassword)).toHaveBeenCalledWith(
        CHANGE_PASSWORD.old_password,
        'super-secret-hash',
      );
      expect(vi.mocked(hashPassword)).toHaveBeenCalledWith(
        CHANGE_PASSWORD.new_password,
      );
      expect(userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: USER_ID, password_hash: 'new-secret-hash' }),
      );
      expect(result.id).toBe(USER_ID);
    });

    it('looks the user up by the authenticated id only', async () => {
      await service.changePassword(USER_ID, CHANGE_PASSWORD);

      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(queryBuilder.where).toHaveBeenCalledWith('user.id = :id', {
        id: USER_ID,
      });
    });

    it('rejects an incorrect current password', async () => {
      vi.mocked(comparePassword).mockResolvedValue(false);

      await expect(
        service.changePassword(USER_ID, CHANGE_PASSWORD),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(vi.mocked(hashPassword)).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a confirmation that does not match the new password', async () => {
      await expect(
        service.changePassword(USER_ID, {
          old_password: CHANGE_PASSWORD.old_password,
          new_password: CHANGE_PASSWORD.new_password,
          confirm_password: 'DifferentPassword123!',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(vi.mocked(comparePassword)).not.toHaveBeenCalled();
      expect(vi.mocked(hashPassword)).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a new password that equals the current one', async () => {
      await expect(
        service.changePassword(USER_ID, {
          old_password: CHANGE_PASSWORD.old_password,
          new_password: CHANGE_PASSWORD.old_password,
          confirm_password: CHANGE_PASSWORD.old_password,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(vi.mocked(hashPassword)).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('returns not found when the authenticated user no longer exists', async () => {
      queryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(
        service.changePassword(USER_ID, CHANGE_PASSWORD),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(vi.mocked(hashPassword)).not.toHaveBeenCalled();
      expect(userRepo.save).not.toHaveBeenCalled();
    });

    it('persists the new hash before returning', async () => {
      const saveOrder: string[] = [];

      vi.mocked(hashPassword).mockImplementation(async () => {
        saveOrder.push('hash');
        return 'new-secret-hash';
      });
      userRepo.save.mockImplementation(async (user: UserEntity) => {
        saveOrder.push('save');
        return user;
      });

      await service.changePassword(USER_ID, CHANGE_PASSWORD);

      expect(saveOrder).toEqual(['hash', 'save']);
      expect(userRepo.save).toHaveBeenCalledTimes(1);
    });

    it('never returns the old hash or the new plaintext password', async () => {
      const result = await service.changePassword(USER_ID, CHANGE_PASSWORD);
      const serialized = JSON.stringify(result);

      expect(result).not.toHaveProperty('password_hash');
      expect(serialized).not.toContain('super-secret-hash');
      expect(serialized).not.toContain('new-secret-hash');
      expect(serialized).not.toContain(CHANGE_PASSWORD.new_password);
      expect(serialized).not.toContain(CHANGE_PASSWORD.old_password);
    });
  });
});
