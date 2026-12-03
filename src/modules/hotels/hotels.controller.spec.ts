import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { RequestWithUser } from '../../common/types/request-with-user.type.js';
import type { CreateHotelDto } from './dto/create-hotel.dto.js';
import type { QueryPartnerHotelDto } from './dto/query-partner-hotel.dto.js';
import type { UpdateHotelAmenitiesDto } from './dto/update-hotel-amenities.dto.js';
import type { UpdateHotelDto } from './dto/update-hotel.dto.js';
import { HotelsController } from './hotels.controller.js';
import { HotelsService } from './hotels.service.js';

describe('HotelsController', () => {
  let controller: HotelsController;

  const request = {
    user: {
      sub: 'user-1',
      roles: [RoleEnum.PARTNER],
    },
  } as RequestWithUser;

  const hotelsService = {
    create: vi.fn(),
    findMine: vi.fn(),
    findMineOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    submit: vi.fn(),
    cancelSubmission: vi.fn(),
    replaceAmenities: vi.fn(),
    addAmenities: vi.fn(),
    removeAmenity: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [HotelsController],
      providers: [{ provide: HotelsService, useValue: hotelsService }],
    }).compile();

    controller = module.get<HotelsController>(HotelsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('requires the PARTNER role for the whole controller', () => {
    expect(Reflect.getMetadata(ROLES_KEY, HotelsController)).toEqual([
      RoleEnum.PARTNER,
    ]);
  });

  it('delegates create with the authenticated user', async () => {
    const dto = { name: 'Sunrise Hotel' } as CreateHotelDto;

    await controller.create(dto, request);

    expect(hotelsService.create).toHaveBeenCalledWith(dto, request.user);
  });

  it('delegates findMine with the authenticated user', async () => {
    const query = { page: 1, limit: 10 } as QueryPartnerHotelDto;

    await controller.findMine(query, request);

    expect(hotelsService.findMine).toHaveBeenCalledWith(query, request.user);
  });

  it('delegates findMineOne with the authenticated user', async () => {
    await controller.findMineOne('hotel-1', {}, request);

    expect(hotelsService.findMineOne).toHaveBeenCalledWith(
      'hotel-1',
      request.user,
      false,
    );
  });

  it('requests images for a partner hotel when include=images is used', async () => {
    await controller.findMineOne('hotel-1', { include: 'images' }, request);

    expect(hotelsService.findMineOne).toHaveBeenCalledWith(
      'hotel-1',
      request.user,
      true,
    );
  });

  it('delegates update with the authenticated user', async () => {
    const dto = { name: 'New name' } as UpdateHotelDto;

    await controller.update('hotel-1', dto, request);

    expect(hotelsService.update).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
  });

  it('delegates remove with the authenticated user', async () => {
    await controller.remove('hotel-1', request);

    expect(hotelsService.remove).toHaveBeenCalledWith('hotel-1', request.user);
  });

  it('delegates submit with the authenticated user', async () => {
    await controller.submit('hotel-1', request);

    expect(hotelsService.submit).toHaveBeenCalledWith('hotel-1', request.user);
  });

  it('delegates cancelSubmission with the authenticated user', async () => {
    await controller.cancelSubmission('hotel-1', request);

    expect(hotelsService.cancelSubmission).toHaveBeenCalledWith(
      'hotel-1',
      request.user,
    );
  });

  it('delegates amenity replacement, adding and removal', async () => {
    const dto = {
      amenity_ids: ['550e8400-e29b-41d4-a716-446655440000'],
    } as UpdateHotelAmenitiesDto;

    await controller.replaceAmenities('hotel-1', dto, request);
    await controller.addAmenities('hotel-1', dto, request);
    await controller.removeAmenity(
      'hotel-1',
      '550e8400-e29b-41d4-a716-446655440000',
      request,
    );

    expect(hotelsService.replaceAmenities).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
    expect(hotelsService.addAmenities).toHaveBeenCalledWith(
      'hotel-1',
      dto,
      request.user,
    );
    expect(hotelsService.removeAmenity).toHaveBeenCalledWith(
      'hotel-1',
      '550e8400-e29b-41d4-a716-446655440000',
      request.user,
    );
  });
});
