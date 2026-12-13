import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';

describe('ProfilesController', () => {
  let controller: ProfilesController;

  const request = {
    user: {
      sub: 'user-1',
      email: 'john.doe@gmail.com',
      name: 'John Doe',
      roles: ['CUSTOMER'],
      jti: 'jti-1',
    },
  } as RequestWithUser;

  const profilesService = {
    findMe: vi.fn(),
    updateMe: vi.fn(),
    changePassword: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProfilesController],
      providers: [{ provide: ProfilesService, useValue: profilesService }],
    }).compile();

    controller = module.get<ProfilesController>(ProfilesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  const methodValue = (name: keyof ProfilesController) =>
    Object.getOwnPropertyDescriptor(ProfilesController.prototype, name)?.value;

  it('requires authentication and no particular global role', () => {
    for (const name of ['findMe', 'updateMe', 'changePassword'] as const) {
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, methodValue(name)),
      ).toBeUndefined();
      expect(Reflect.getMetadata(ROLES_KEY, methodValue(name))).toBeUndefined();
    }
  });

  it('reads the profile by the authenticated user id', async () => {
    await controller.findMe(request);

    expect(profilesService.findMe).toHaveBeenCalledWith('user-1');
  });

  it('updates the profile of the authenticated user only', async () => {
    const dto: UpdateProfileDto = { full_name: 'Jane Doe' };

    await controller.updateMe(dto, request);

    expect(profilesService.updateMe).toHaveBeenCalledWith('user-1', dto);
  });

  it('changes the password of the authenticated user only', async () => {
    const dto: ChangePasswordDto = {
      old_password: 'CurrentPassword123!',
      new_password: 'NewPassword123!',
      confirm_password: 'NewPassword123!',
    };

    await controller.changePassword(dto, request);

    expect(profilesService.changePassword).toHaveBeenCalledWith('user-1', dto);
  });
});
