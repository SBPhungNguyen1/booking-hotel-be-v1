import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../../common/decorators/role.decorator.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { QueryCategoryDto } from './dto/query-category.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';

describe('CategoriesController', () => {
  let controller: CategoriesController;

  const categoriesService = {
    create: vi.fn(),
    findAll: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: CategoriesService, useValue: categoriesService }],
    }).compile();

    controller = module.get<CategoriesController>(CategoriesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates create to the service', async () => {
    const dto = {
      name_en: 'Internet',
      name_vi: 'Internet',
      slug: 'internet',
      icon: 'wifi',
      display_order: 0,
    } as CreateCategoryDto;

    await controller.create(dto);

    expect(categoriesService.create).toHaveBeenCalledWith(dto);
  });

  it('delegates findAll to the service', async () => {
    const query = { page: 1, limit: 10 } as QueryCategoryDto;

    await controller.findAll(query);

    expect(categoriesService.findAll).toHaveBeenCalledWith(query);
  });

  it('delegates findOne to the service', async () => {
    await controller.findOne('category-1');

    expect(categoriesService.findOne).toHaveBeenCalledWith('category-1');
  });

  it('delegates update to the service', async () => {
    const dto = { name_en: 'Wi-Fi' } as UpdateCategoryDto;

    await controller.update('category-1', dto);

    expect(categoriesService.update).toHaveBeenCalledWith('category-1', dto);
  });

  it('delegates remove to the service', async () => {
    await controller.remove('category-1');

    expect(categoriesService.remove).toHaveBeenCalledWith('category-1');
  });

  it('restricts category writes to administrators', () => {
    const handlerFor = (name: 'create' | 'update' | 'remove') =>
      Object.getOwnPropertyDescriptor(CategoriesController.prototype, name)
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
      Reflect.getMetadata(ROLES_KEY, CategoriesController),
    ).toBeUndefined();
  });
});
