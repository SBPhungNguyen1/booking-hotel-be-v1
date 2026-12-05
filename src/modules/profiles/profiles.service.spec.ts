import { NotFoundException } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { UserEntity } from '../users/entities/user.entity.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ProfilesService } from './profiles.service.js';

const USER_ID = 'user-1';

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

  const userRepo = {
    findOne: vi.fn(),
    save: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    userRepo.findOne.mockResolvedValue(makeUser());
    userRepo.save.mockImplementation(async (user: UserEntity) => user);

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
});
