import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { BulkCreateRoomInventoryDto } from './dto/bulk-create-room-inventory.dto.js';
import type { CreateRoomInventoryDto } from './dto/create-room-inventory.dto.js';
import type { QueryRoomInventoriesDto } from './dto/query-room-inventories.dto.js';
import type { UpdateRoomInventoryDto } from './dto/update-room-inventory.dto.js';
import { RoomInventoriesController } from './room-inventories.controller.js';
import { RoomInventoriesService } from './room-inventories.service.js';

describe('RoomInventoriesController', () => {
  let controller: RoomInventoriesController;

  const roomInventoriesService = {
    create: vi.fn(),
    bulkCreate: vi.fn(),
    findAll: vi.fn(),
    findOneByDate: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  const request = { user: { sub: 'user-1' } } as RequestWithUser;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RoomInventoriesController],
      providers: [
        { provide: RoomInventoriesService, useValue: roomInventoriesService },
      ],
    }).compile();

    controller = module.get<RoomInventoriesController>(
      RoomInventoriesController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires the PARTNER role for the controller', () => {
    expect(Reflect.getMetadata(ROLES_KEY, RoomInventoriesController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('delegates create with the route ids, body and user', async () => {
    const dto = { date: '2026-12-10' } as CreateRoomInventoryDto;

    await controller.create('hotel-1', 'room-1', dto, request);

    expect(roomInventoriesService.create).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      dto,
      request.user,
    );
  });

  it('delegates bulk create with the route ids, body and user', async () => {
    const dto = { start_date: '2026-12-10' } as BulkCreateRoomInventoryDto;

    await controller.bulkCreate('hotel-1', 'room-1', dto, request);

    expect(roomInventoriesService.bulkCreate).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      dto,
      request.user,
    );
  });

  it('delegates findAll with the query and user', async () => {
    const query = { start_date: '2026-12-10' } as QueryRoomInventoriesDto;

    await controller.findAll('hotel-1', 'room-1', query, request);

    expect(roomInventoriesService.findAll).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      query,
      request.user,
    );
  });

  it('delegates findOneByDate with the date and user', async () => {
    await controller.findOneByDate('hotel-1', 'room-1', '2026-12-10', request);

    expect(roomInventoriesService.findOneByDate).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      '2026-12-10',
      request.user,
    );
  });

  it('delegates findOne with the inventory id and user', async () => {
    await controller.findOne('hotel-1', 'room-1', 'inventory-1', request);

    expect(roomInventoriesService.findOne).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'inventory-1',
      request.user,
    );
  });

  it('delegates update with the inventory id, body and user', async () => {
    const dto = { total_rooms: 8 } as UpdateRoomInventoryDto;

    await controller.update('hotel-1', 'room-1', 'inventory-1', dto, request);

    expect(roomInventoriesService.update).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'inventory-1',
      dto,
      request.user,
    );
  });

  it('delegates remove with the inventory id and user', async () => {
    await controller.remove('hotel-1', 'room-1', 'inventory-1', request);

    expect(roomInventoriesService.remove).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'inventory-1',
      request.user,
    );
  });
});
