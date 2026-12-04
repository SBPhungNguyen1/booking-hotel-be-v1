import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import type { QueryPublicRoomDto } from './dto/query-public-room.dto.js';
import { PublicRoomsController } from './public-rooms.controller.js';
import { RoomsService } from './rooms.service.js';

describe('PublicRoomsController', () => {
  let controller: PublicRoomsController;

  const roomsService = {
    findPublicAll: vi.fn(),
    findPublicOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicRoomsController],
      providers: [{ provide: RoomsService, useValue: roomsService }],
    }).compile();

    controller = module.get<PublicRoomsController>(PublicRoomsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('marks the whole controller as public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicRoomsController)).toBe(
      true,
    );
  });

  it('delegates findAll to public room discovery', async () => {
    const query = { page: 1, limit: 10 } as QueryPublicRoomDto;

    await controller.findAll('hotel-1', query);

    expect(roomsService.findPublicAll).toHaveBeenCalledWith('hotel-1', query);
  });

  it('delegates findOne with both route ids', async () => {
    await controller.findOne('hotel-1', 'room-1');

    expect(roomsService.findPublicOne).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
    );
  });
});
