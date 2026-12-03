import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { QueryAdminHotelDto } from './dto/query-admin-hotel.dto.js';
import type { RejectHotelDto } from './dto/reject-hotel.dto.js';
import { AdminHotelsController } from './admin-hotels.controller.js';
import { HotelsService } from './hotels.service.js';

describe('AdminHotelsController', () => {
  let controller: AdminHotelsController;

  const request = {
    user: {
      sub: 'admin-1',
      roles: [RoleEnum.ADMIN],
    },
  } as RequestWithUser;

  const hotelsService = {
    adminFindAll: vi.fn(),
    adminFindOne: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
    suspend: vi.fn(),
    restore: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminHotelsController],
      providers: [{ provide: HotelsService, useValue: hotelsService }],
    }).compile();

    controller = module.get<AdminHotelsController>(AdminHotelsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires the ADMIN role for the whole controller', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminHotelsController)).toEqual([
      RoleEnum.ADMIN,
    ]);
  });

  it('delegates findAll with the authenticated admin', async () => {
    const query = { page: 1, limit: 10 } as QueryAdminHotelDto;

    await controller.findAll(query, request);

    expect(hotelsService.adminFindAll).toHaveBeenCalledWith(
      query,
      request.user,
    );
  });

  it('delegates findOne with the authenticated admin', async () => {
    await controller.findOne('hotel-1', {}, request);

    expect(hotelsService.adminFindOne).toHaveBeenCalledWith(
      'hotel-1',
      request.user,
      false,
    );
  });

  it('requests images for an admin hotel when include=images is used', async () => {
    await controller.findOne('hotel-1', { include: 'images' }, request);

    expect(hotelsService.adminFindOne).toHaveBeenCalledWith(
      'hotel-1',
      request.user,
      true,
    );
  });

  it('delegates approve with the authenticated admin', async () => {
    await controller.approve('hotel-1', request);

    expect(hotelsService.approve).toHaveBeenCalledWith('hotel-1', request.user);
  });

  it('delegates reject with the authenticated admin', async () => {
    const dto = { rejection_reason: 'Missing photos' } as RejectHotelDto;

    await controller.reject('hotel-1', dto, request);

    expect(hotelsService.reject).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
  });

  it('delegates suspend with the authenticated admin', async () => {
    await controller.suspend('hotel-1', request);

    expect(hotelsService.suspend).toHaveBeenCalledWith('hotel-1', request.user);
  });

  it('delegates restore with the authenticated admin', async () => {
    await controller.restore('hotel-1', request);

    expect(hotelsService.restore).toHaveBeenCalledWith('hotel-1', request.user);
  });
});
