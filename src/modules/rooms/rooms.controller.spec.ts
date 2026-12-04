import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreateRoomDto } from './dto/create-room.dto.js';
import type { QueryRoomDto } from './dto/query-room.dto.js';
import type { UpdateRoomDto } from './dto/update-room.dto.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

describe('RoomsController', () => {
  let controller: RoomsController;

  const roomsService = {
    create: vi.fn(),
    findAllForHotel: vi.fn(),
    findOneForHotel: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    activate: vi.fn(),
    deactivate: vi.fn(),
  };

  const request = { user: { sub: 'user-1' } } as RequestWithUser;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RoomsController],
      providers: [{ provide: RoomsService, useValue: roomsService }],
    }).compile();

    controller = module.get<RoomsController>(RoomsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires the PARTNER role for the controller', () => {
    expect(Reflect.getMetadata(ROLES_KEY, RoomsController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('delegates create with the route hotel id and user', async () => {
    const dto = { name: 'Deluxe Double Room' } as CreateRoomDto;

    await controller.create('hotel-1', dto, request);

    expect(roomsService.create).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
  });

  it('delegates findAll with the query and user', async () => {
    const query = { page: 1, limit: 10 } as QueryRoomDto;

    await controller.findAll('hotel-1', query, request);

    expect(roomsService.findAllForHotel).toHaveBeenCalledWith(
      'hotel-1',
      query,
      request.user,
    );
  });

  it('delegates findOne with both route ids and user', async () => {
    await controller.findOne('hotel-1', 'room-1', request);

    expect(roomsService.findOneForHotel).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      request.user,
    );
  });

  it('delegates update with both route ids, body and user', async () => {
    const dto = { name: 'Family Room' } as UpdateRoomDto;

    await controller.update('hotel-1', 'room-1', dto, request);

    expect(roomsService.update).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      dto,
      request.user,
    );
  });

  it('delegates remove with both route ids and user', async () => {
    await controller.remove('hotel-1', 'room-1', request);

    expect(roomsService.remove).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      request.user,
    );
  });

  it('delegates activate and deactivate with both route ids and user', async () => {
    await controller.activate('hotel-1', 'room-1', request);
    await controller.deactivate('hotel-1', 'room-1', request);

    expect(roomsService.activate).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      request.user,
    );
    expect(roomsService.deactivate).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      request.user,
    );
  });
});
