import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreateRoomImageDto } from './dto/create-room-image.dto.js';
import type { ReorderRoomImagesDto } from './dto/reorder-room-images.dto.js';
import type { UpdateRoomImageDto } from './dto/update-room-image.dto.js';
import { RoomImagesController } from './room-images.controller.js';
import { RoomImagesService } from './room-images.service.js';

describe('RoomImagesController', () => {
  let controller: RoomImagesController;

  const roomImagesService = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reorder: vi.fn(),
  };

  const request = { user: { sub: 'user-1' } } as RequestWithUser;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [RoomImagesController],
      providers: [{ provide: RoomImagesService, useValue: roomImagesService }],
    }).compile();

    controller = module.get<RoomImagesController>(RoomImagesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires the PARTNER role for the controller', () => {
    expect(Reflect.getMetadata(ROLES_KEY, RoomImagesController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('delegates create with both route ids, body and user', async () => {
    const dto = {
      image_url: 'https://example.com/room-image.jpg',
    } as CreateRoomImageDto;

    await controller.create('hotel-1', 'room-1', dto, request);

    expect(roomImagesService.create).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      dto,
      request.user,
    );
  });

  it('delegates findAll with both route ids and user', async () => {
    await controller.findAll('hotel-1', 'room-1', request);

    expect(roomImagesService.findAll).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      request.user,
    );
  });

  it('delegates findOne with all three route ids and user', async () => {
    await controller.findOne('hotel-1', 'room-1', 'image-1', request);

    expect(roomImagesService.findOne).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'image-1',
      request.user,
    );
  });

  it('delegates update with all route ids, body and user', async () => {
    const dto = { display_order: 1 } as UpdateRoomImageDto;

    await controller.update('hotel-1', 'room-1', 'image-1', dto, request);

    expect(roomImagesService.update).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'image-1',
      dto,
      request.user,
    );
  });

  it('delegates remove with all route ids and user', async () => {
    await controller.remove('hotel-1', 'room-1', 'image-1', request);

    expect(roomImagesService.remove).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      'image-1',
      request.user,
    );
  });

  it('delegates reorder with both route ids, body and user', async () => {
    const dto = { items: [] } as ReorderRoomImagesDto;

    await controller.reorder('hotel-1', 'room-1', dto, request);

    expect(roomImagesService.reorder).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      dto,
      request.user,
    );
  });
});
