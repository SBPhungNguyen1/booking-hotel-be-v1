import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import { AmenitiesController } from './amenities.controller.js';
import { AmenitiesService } from './amenities.service.js';
import type { CreateAmenityDto } from './dto/create-amenity.dto.js';
import type { QueryAmenityDto } from './dto/query-amenity.dto.js';
import type { UpdateAmenityDto } from './dto/update-amenity.dto.js';

describe('AmenitiesController', () => {
  let controller: AmenitiesController;

  const amenitiesService = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AmenitiesController],
      providers: [{ provide: AmenitiesService, useValue: amenitiesService }],
    }).compile();

    controller = module.get<AmenitiesController>(AmenitiesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates create to the service', async () => {
    const dto = {
      category_id: '550e8400-e29b-41d4-a716-446655440000',
      name_en: 'Wi-Fi',
      name_vi: 'Wi-Fi',
      slug: 'wifi',
      icon: 'wifi',
    } as CreateAmenityDto;

    await controller.create(dto);

    expect(amenitiesService.create).toHaveBeenCalledWith(dto);
  });

  it('delegates findAll to the service', async () => {
    const query = { page: 1, limit: 10 } as QueryAmenityDto;

    await controller.findAll(query);

    expect(amenitiesService.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates findOne to the service', async () => {
    await controller.findOne('amenity-1');

    expect(amenitiesService.findOne).toHaveBeenCalledWith('amenity-1');
  });

  it('delegates update to the service', async () => {
    const dto = { name_en: 'Wi-Fi 6' } as UpdateAmenityDto;

    await controller.update('amenity-1', dto);

    expect(amenitiesService.update).toHaveBeenCalledWith('amenity-1', dto);
  });

  it('delegates remove to the service', async () => {
    await controller.remove('amenity-1');

    expect(amenitiesService.remove).toHaveBeenCalledWith('amenity-1');
  });

  it('restricts amenity writes to administrators', () => {
    const handlerFor = (name: 'create' | 'update' | 'remove') =>
      Object.getOwnPropertyDescriptor(AmenitiesController.prototype, name)
        ?.value as object;

    expect(Reflect.getMetadata(ROLES_KEY, handlerFor('create'))).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerFor('update'))).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(Reflect.getMetadata(ROLES_KEY, handlerFor('remove'))).toEqual([
      RoleEnum.ADMIN,
    ]);
    expect(
      Reflect.getMetadata(ROLES_KEY, AmenitiesController),
    ).toBeUndefined();
  });
});
