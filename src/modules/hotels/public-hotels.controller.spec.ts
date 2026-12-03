import { Test, TestingModule } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator.js';
import type { QueryHotelDto } from './dto/query-hotel.dto.js';
import { HotelsService } from './hotels.service.js';
import { PublicHotelsController } from './public-hotels.controller.js';

describe('PublicHotelsController', () => {
  let controller: PublicHotelsController;

  const hotelsService = {
    findPublicAll: vi.fn(),
    findPublicOne: vi.fn(),
    findPublicAmenities: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicHotelsController],
      providers: [{ provide: HotelsService, useValue: hotelsService }],
    }).compile();

    controller = module.get<PublicHotelsController>(PublicHotelsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('marks the whole controller as public', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicHotelsController)).toBe(
      true,
    );
  });

  it('delegates findAll to the service', async () => {
    const query = { page: 1, limit: 10 } as QueryHotelDto;

    await controller.findAll(query);

    expect(hotelsService.findPublicAll).toHaveBeenCalledWith(query);
  });

  it('delegates findOne by slug to the service', async () => {
    await controller.findOne('sunrise-hotel', {});

    expect(hotelsService.findPublicOne).toHaveBeenCalledWith(
      'sunrise-hotel',
      false,
    );
  });

  it('requests images from the service when include=images is used', async () => {
    await controller.findOne('sunrise-hotel', { include: 'images' });

    expect(hotelsService.findPublicOne).toHaveBeenCalledWith(
      'sunrise-hotel',
      true,
    );
  });

  it('delegates findAmenities by slug to the service', async () => {
    await controller.findAmenities('sunrise-hotel');

    expect(hotelsService.findPublicAmenities).toHaveBeenCalledWith(
      'sunrise-hotel',
    );
  });
});
