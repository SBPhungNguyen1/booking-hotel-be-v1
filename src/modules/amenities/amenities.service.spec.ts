import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { QueryFailedError } from 'typeorm';

import { CategoryEntity } from '../categories/entities/category.entity.js';
import { AmenitiesService } from './amenities.service.js';
import type { CreateAmenityDto } from './dto/create-amenity.dto.js';
import type { QueryAmenityDto } from './dto/query-amenity.dto.js';
import type { UpdateAmenityDto } from './dto/update-amenity.dto.js';
import { AmenityEntity } from './entities/amenity.entity.js';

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

const makeAmenity = (
  overrides: Partial<AmenityEntity> = {},
): AmenityEntity =>
  ({
    id: 'amenity-1',
    category_id: 'category-1',
    name_en: 'Wi-Fi',
    name_vi: 'Wi-Fi',
    slug: 'wifi',
    icon: 'wifi',
    category: makeCategory(),
    created_at: new Date('2026-01-01T00:00:00.000Z'),
    updated_at: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  }) as AmenityEntity;

const uniqueSlugError = () =>
  new QueryFailedError(
    'INSERT INTO amenities (slug) VALUES ($1)',
    ['wifi'],
    Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    }),
  );

describe('AmenitiesService', () => {
  let service: AmenitiesService;
  let amenity: AmenityEntity;
  let category: CategoryEntity;

  const queryBuilder = {
    innerJoinAndSelect: vi.fn(),
    andWhere: vi.fn(),
    where: vi.fn(),
    orderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    withDeleted: vi.fn(),
    getOne: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
  };

  const amenityRepo = {
    create: vi.fn(),
    save: vi.fn(),
    exists: vi.fn(),
    softDelete: vi.fn(),
    createQueryBuilder: vi.fn(() => queryBuilder),
  };

  const categoryRepo = {
    findOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    category = makeCategory();
    amenity = makeAmenity({ category });

    for (const method of Object.values(queryBuilder)) {
      method.mockReturnValue(queryBuilder);
    }
    queryBuilder.getOne.mockResolvedValue(amenity);
    queryBuilder.getMany.mockResolvedValue([amenity]);
    queryBuilder.getManyAndCount.mockResolvedValue([[amenity], 1]);

    amenityRepo.create.mockImplementation((data: Partial<AmenityEntity>) =>
      makeAmenity(data),
    );
    amenityRepo.save.mockImplementation(async (item: AmenityEntity) => item);
    amenityRepo.exists.mockResolvedValue(false);
    amenityRepo.softDelete.mockResolvedValue({ affected: 1, raw: [] });

    categoryRepo.findOne.mockResolvedValue(category);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AmenitiesService,
        {
          provide: I18nService,
          useValue: { t: vi.fn((key: string) => key) },
        },
        {
          provide: getRepositoryToken(AmenityEntity),
          useValue: amenityRepo,
        },
        {
          provide: getRepositoryToken(CategoryEntity),
          useValue: categoryRepo,
        },
      ],
    }).compile();

    service = module.get<AmenitiesService>(AmenitiesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates an amenity in an existing category', async () => {
      const dto: CreateAmenityDto = {
        category_id: 'category-1',
        name_en: 'Wi-Fi',
        name_vi: 'Wi-Fi',
        slug: 'wifi',
        icon: 'wifi',
      };

      const result = await service.create(dto);

      expect(categoryRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'category-1' },
      });
      expect(amenityRepo.exists).toHaveBeenCalledWith({
        where: { slug: 'wifi' },
      });
      expect(amenityRepo.create).toHaveBeenCalledWith(dto);
      expect(amenityRepo.save).toHaveBeenCalled();
      expect(result.slug).toBe('wifi');
      expect(result.category).toBe(category);
    });

    it('rejects a category that does not exist', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create({
          category_id: 'missing-category',
          name_en: 'Wi-Fi',
          name_vi: 'Wi-Fi',
          slug: 'wifi',
          icon: 'wifi',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(amenityRepo.create).not.toHaveBeenCalled();
      expect(amenityRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a soft-deleted category', async () => {
      // TypeORM excludes soft-deleted rows, so the category reads as missing.
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create({
          category_id: 'deleted-category',
          name_en: 'Wi-Fi',
          name_vi: 'Wi-Fi',
          slug: 'wifi',
          icon: 'wifi',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(amenityRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a slug already used by an active amenity', async () => {
      amenityRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.create({
          category_id: 'category-1',
          name_en: 'Wi-Fi',
          name_vi: 'Wi-Fi',
          slug: 'wifi',
          icon: 'wifi',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(amenityRepo.create).not.toHaveBeenCalled();
    });

    it('rejects a concurrent insert that violates the unique constraint', async () => {
      amenityRepo.save.mockRejectedValueOnce(uniqueSlugError());

      await expect(
        service.create({
          category_id: 'category-1',
          name_en: 'Wi-Fi',
          name_vi: 'Wi-Fi',
          slug: 'wifi',
          icon: 'wifi',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns active amenities joined with their active category', async () => {
      const result = await service.findAll({
        page: 1,
        limit: 10,
      } as QueryAmenityDto);

      expect(amenityRepo.createQueryBuilder).toHaveBeenCalledWith('amenity');
      expect(queryBuilder.innerJoinAndSelect).toHaveBeenCalledWith(
        'amenity.category',
        'category',
      );
      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'category.deleted_at IS NULL',
      );
      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'amenity.created_at',
        'DESC',
      );
      expect(queryBuilder.withDeleted).not.toHaveBeenCalled();
      expect(result).toEqual({
        items: [amenity],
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
        search: 'wi',
      } as QueryAmenityDto);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        '(amenity.name_en ILIKE :search OR amenity.name_vi ILIKE :search OR amenity.slug ILIKE :search)',
        { search: '%wi%' },
      );
    });

    it('filters by category_id', async () => {
      await service.findAll({
        page: 1,
        limit: 10,
        category_id: 'category-1',
      } as QueryAmenityDto);

      expect(queryBuilder.andWhere).toHaveBeenCalledWith(
        'amenity.category_id = :category_id',
        { category_id: 'category-1' },
      );
    });

    it('applies a supported sort field and order', async () => {
      await service.findAll({
        page: 1,
        limit: 10,
        sort: 'name_en',
        order: 'ASC',
      } as QueryAmenityDto);

      expect(queryBuilder.orderBy).toHaveBeenCalledWith(
        'amenity.name_en',
        'ASC',
      );
    });

    it('rejects an unsupported sort field', async () => {
      await expect(
        service.findAll({
          page: 1,
          limit: 10,
          sort: 'icon',
        } as unknown as QueryAmenityDto),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(queryBuilder.getManyAndCount).not.toHaveBeenCalled();
    });

    it('rejects an unsupported sort order', async () => {
      await expect(
        service.findAll({
          page: 1,
          limit: 10,
          order: 'SIDEWAYS',
        } as unknown as QueryAmenityDto),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns every record when limit is -1', async () => {
      const result = await service.findAll({
        page: 1,
        limit: -1,
      } as QueryAmenityDto);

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
    it('returns an active amenity with its category', async () => {
      const result = await service.findOne('amenity-1');

      expect(queryBuilder.innerJoinAndSelect).toHaveBeenCalledWith(
        'amenity.category',
        'category',
      );
      expect(queryBuilder.where).toHaveBeenCalledWith('amenity.id = :id', {
        id: 'amenity-1',
      });
      expect(result).toBe(amenity);
      expect(result.category).toBe(category);
    });

    it('throws NotFoundException for a missing amenity', async () => {
      queryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('does not return a soft-deleted amenity', async () => {
      // Soft-deleted amenities are excluded by TypeORM and the query builder.
      queryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(service.findOne('amenity-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(queryBuilder.withDeleted).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates supplied fields and keeps the others unchanged', async () => {
      const result = await service.update('amenity-1', {
        name_en: 'Wi-Fi 6',
      } as UpdateAmenityDto);

      expect(amenityRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name_en: 'Wi-Fi 6',
          name_vi: 'Wi-Fi',
          slug: 'wifi',
          icon: 'wifi',
          category_id: 'category-1',
        }),
      );
      expect(result.name_en).toBe('Wi-Fi 6');
    });

    it('changes the category after validating it', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(
        makeCategory({ id: 'category-2', slug: 'services' }),
      );

      const result = await service.update('amenity-1', {
        category_id: 'category-2',
      } as UpdateAmenityDto);

      expect(categoryRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'category-2' },
      });
      expect(amenityRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ category_id: 'category-2' }),
      );
      expect(result.category_id).toBe('category-2');
    });

    it('rejects a non-existent category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('amenity-1', {
          category_id: 'missing-category',
        } as UpdateAmenityDto),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(amenityRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a soft-deleted category', async () => {
      categoryRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.update('amenity-1', {
          category_id: 'deleted-category',
        } as UpdateAmenityDto),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(amenityRepo.save).not.toHaveBeenCalled();
    });

    it('checks a changed slug while excluding the current amenity', async () => {
      const result = await service.update('amenity-1', {
        slug: 'wifi-6',
      } as UpdateAmenityDto);

      expect(amenityRepo.exists).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ slug: 'wifi-6' }),
        }),
      );
      expect(result.slug).toBe('wifi-6');
    });

    it('does not check the slug when it is unchanged', async () => {
      await service.update('amenity-1', {
        slug: 'wifi',
      } as UpdateAmenityDto);

      expect(amenityRepo.exists).not.toHaveBeenCalled();
    });

    it('rejects a slug used by another active amenity', async () => {
      amenityRepo.exists.mockResolvedValueOnce(true);

      await expect(
        service.update('amenity-1', {
          slug: 'parking',
        } as UpdateAmenityDto),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(amenityRepo.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for a missing amenity', async () => {
      queryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(
        service.update('missing-id', {
          name_en: 'Wi-Fi 6',
        } as UpdateAmenityDto),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects a concurrent update that violates the unique constraint', async () => {
      amenityRepo.exists.mockResolvedValueOnce(false);
      amenityRepo.save.mockRejectedValueOnce(uniqueSlugError());

      await expect(
        service.update('amenity-1', {
          slug: 'wifi',
        } as UpdateAmenityDto),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('remove', () => {
    it('soft deletes the amenity', async () => {
      const result = await service.remove('amenity-1');

      expect(amenityRepo.softDelete).toHaveBeenCalledWith('amenity-1');
      expect(result).toBeNull();
    });

    it('throws NotFoundException for a missing amenity', async () => {
      queryBuilder.getOne.mockResolvedValueOnce(null);

      await expect(service.remove('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(amenityRepo.softDelete).not.toHaveBeenCalled();
    });

    it('does not delete the category of the amenity', async () => {
      await service.remove('amenity-1');

      expect(amenityRepo.softDelete).toHaveBeenCalledTimes(1);
      expect(categoryRepo).not.toHaveProperty('softDelete');
      expect(categoryRepo).not.toHaveProperty('delete');
    });
  });
});
