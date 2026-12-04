import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getMetadataArgsStorage, QueryFailedError } from 'typeorm';

import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { QueryCategoryDto } from './dto/query-category.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoryEntity } from './entities/category.entity.js';
import { CategoriesService } from './categories.service.js';

const makeCategory = (
  overrides: Partial<CategoryEntity> = {},
): CategoryEntity =>
  ({
    id: 'category-1',
    name_en: 'Internet',
    name_vi: 'Internet',
    slug: 'internet',
    icon: 'wifi',
    display_order: 0,
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as CategoryEntity;

const uniqueSlugError = () =>
  new QueryFailedError(
    'INSERT INTO amenity_categories (slug) VALUES ($1)',
    ['internet'],
    Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    }),
  );

describe('CategoriesService', () => {
  let service: CategoriesService;
  let category: CategoryEntity;

  const queryBuilder = {
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    withDeleted: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const categoryRepo = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    exists: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => queryBuilder),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    category = makeCategory();

    for (const method of Object.values(queryBuilder)) {
      method.mockReturnValue(queryBuilder);
    }
    queryBuilder.getMany.mockResolvedValue([category]);
    queryBuilder.getManyAndCount.mockResolvedValue([[category], 1]);

    categoryRepo.create.mockImplementation((data: Partial<CategoryEntity>) =>
      makeCategory(data),
    );
    categoryRepo.save.mockImplementation(async (item: CategoryEntity) => item);
    categoryRepo.findOne.mockResolvedValue(category);
    categoryRepo.exists.mockResolvedValue(false);
    categoryRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(CategoryEntity),
          useValue: categoryRepo,
        },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('maps to the amenity_categories table', () => {
    const table = getMetadataArgsStorage().tables.find(
      (item) => item.target === CategoryEntity,
    );

    expect(table?.name).toBe('amenity_categories');
  });

  it('declares a partial unique index for active slugs', () => {
    const index = getMetadataArgsStorage().indices.find(
      (item) =>
        item.target === CategoryEntity &&
        item.name === 'IDX_amenity_categories_slug_active',
    );

    expect(index).toMatchObject({
      name: 'IDX_amenity_categories_slug_active',
      columns: ['slug'],
      unique: true,
      where: 'deleted_at IS NULL',
    });
  });

  describe('create', () => {
    it('creates a category when the slug is available', async () => {
      const dto: CreateCategoryDto = {
        name_en: 'Internet',
        name_vi: 'Internet',
        slug: 'internet',
        icon: 'wifi',
        display_order: 0,
      };

      const result = await service.create(dto);

      expect(categoryRepo.exists).toHaveBeenCalledWith({
        where: { slug: 'internet' },
      });
      expect(categoryRepo.create).toHaveBeenCalledWith(dto);
      expect(categoryRepo.save).toHaveBeenCalled();
      expect(result.slug).toBe('internet');
    });

    it('rejects a slug already used by an active category', async () => {
      categoryRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.create({
          name_en: 'Internet',
          name_vi: 'Internet',
          slug: 'internet',
          icon: 'wifi',
          display_order: 0,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(categoryRepo.create).not.toHaveBeenCalled();
    });

    it('allows reusing the slug of a soft-deleted category', async () => {
      await service.remove('category-1');

      const result = await service.create({
        name_en: 'Internet',
        name_vi: 'Internet',
        slug: 'internet',
        icon: 'wifi',
        display_order: 0,
      });

      expect(categoryRepo.exists).toHaveBeenCalledWith({
        where: { slug: 'internet' },
      });
      expect(result.slug).toBe('internet');
    });

    it('rejects a concurrent insert that violates the unique index', async () => {
      categoryRepo.save.mockRejectedValueOnce(uniqueSlugError());

      await expect(
        service.create({
          name_en: 'Internet',
          name_vi: 'Internet',
          slug: 'internet',
          icon: 'wifi',
          display_order: 0,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns active categories sorted by display_order ASC by default', async () => {
      const query = { page: 1, limit: 10 } as QueryCategoryDto;

      const result = await service.findAll(query);

      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'category.display_order',
        'ASC',
      );
      expect(queryBuilder.withDeleted).not.toHaveBeenCalled();
      expect(result).toEqual({
        items: [category],
        meta: {
          page: 1,
          limit: 10,
          total: 1,
          total_pages: 1,
        },
      });
    });

    it('searches name_en, name_vi and slug', async () => {
      await service.findAll({
        page: 1,
        limit: 10,
        search: 'inter',
      } as QueryCategoryDto);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        '(category.name_en ILIKE :search OR category.name_vi ILIKE :search OR category.slug ILIKE :search)',
        { search: '%inter%' },
      );
    });

    it('applies a supported sort field and order', async () => {
      await service.findAll({
        page: 1,
        limit: 10,
        sort: 'name_en',
        order: 'DESC',
      } as QueryCategoryDto);

      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'category.name_en',
        'DESC',
      );
    });

    it('rejects an unsupported sort field', async () => {
      await expect(
        service.findAll({
          page: 1,
          limit: 10,
          sort: 'icon',
        } as unknown as QueryCategoryDto),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(queryBuilder.getManyAndCount).not.toHaveBeenCalled();
    });

    it('returns every record when limit is -1', async () => {
      const result = await service.findAll({
        page: 1,
        limit: -1,
      } as QueryCategoryDto);

      expect(queryBuilder.skip).not.toHaveBeenCalled();
      expect(result.meta).toEqual({
        page: 1,
        limit: -1,
        total: 1,
        total_pages: 1,
      });
    });
  });

  describe('findOne', () => {
    it('returns an active category', async () => {
      const result = await service.findOne('category-1');

      expect(result).toBe(category);
      expect(categoryRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'category-1' },
      });
    });

    it('throws NotFoundException for a missing category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('does not return a soft-deleted category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.findOne('category-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(queryBuilder.withDeleted).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates supplied fields and keeps the others unchanged', async () => {
      const result = await service.update('category-1', {
        name_en: 'Wi-Fi',
      } as UpdateCategoryDto);

      expect(categoryRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name_en: 'Wi-Fi',
          name_vi: 'Internet',
          slug: 'internet',
          icon: 'wifi',
          display_order: 0,
        }),
      );
      expect(result.name_en).toBe('Wi-Fi');
    });

    it('checks a changed slug while excluding the current category', async () => {
      categoryRepo.exists.mockResolvedValueOnce(false);

      const result = await service.update('category-1', {
        slug: 'web',
      } as UpdateCategoryDto);

      expect(categoryRepo.exists).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ slug: 'web' }),
        }),
      );
      expect(result.slug).toBe('web');
    });

    it('does not check the slug when it is unchanged', async () => {
      await service.update('category-1', {
        slug: 'internet',
      } as UpdateCategoryDto);

      expect(categoryRepo.exists).not.toHaveBeenCalled();
    });

    it('rejects a slug used by another active category', async () => {
      categoryRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.update('category-1', {
          slug: 'parking',
        } as UpdateCategoryDto),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(categoryRepo.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a missing category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('missing-id', {
          name_en: 'Wi-Fi',
        } as UpdateCategoryDto),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a concurrent update that violates the unique index', async () => {
      categoryRepo.exists.mockResolvedValueOnce(false);
      categoryRepo.save.mockRejectedValueOnce(uniqueSlugError());

      await expect(
        service.update('category-1', {
          slug: 'internet',
        } as UpdateCategoryDto),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('remove', () => {
    it('soft deletes the category', async () => {
      const result = await service.remove('category-1');

      expect(categoryRepo.softDelete).toHaveBeenCalledWith('category-1');
      expect(result).toBeNull();
    });

    it('throws NotFoundException for a missing category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.remove('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(categoryRepo.softDelete).not.toHaveBeenCalled();
    });
  });
});
