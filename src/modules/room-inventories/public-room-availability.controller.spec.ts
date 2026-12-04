import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import type { QueryPublicAvailabilityDto } from './dto/query-public-availability.dto.js';
import { PublicRoomAvailabilityController } from './public-room-availability.controller.js';
import { RoomInventoriesService } from './room-inventories.service.js';

describe('PublicRoomAvailabilityController', () => {
  let controller: PublicRoomAvailabilityController;

  const roomInventoriesService = {
    findPublicAvailability: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicRoomAvailabilityController],
      providers: [
        { provide: RoomInventoriesService, useValue: roomInventoriesService },
      ],
    }).compile();

    controller = module.get<PublicRoomAvailabilityController>(
      PublicRoomAvailabilityController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('marks the whole controller as public', () => {
    expect(
      Reflect.getMetadata(IS_PUBLIC_KEY, PublicRoomAvailabilityController),
    ).toBe(true);
  });

  it('delegates availability to the service without a user', async () => {
    const query = {
      start_date: '2026-12-10',
      end_date: '2026-12-20',
    } as QueryPublicAvailabilityDto;

    await controller.findAll('hotel-1', 'room-1', query);

    expect(roomInventoriesService.findPublicAvailability).toHaveBeenCalledWith(
      'hotel-1',
      'room-1',
      query,
    );
  });
});
