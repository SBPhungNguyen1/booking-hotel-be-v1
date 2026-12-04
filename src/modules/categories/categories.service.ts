import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, QueryFailedError, Repository } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import {
  CATEGORY_SORT_FIELDS,
  QueryCategoryDto,
} from './dto/query-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoryEntity } from './entities/category.entity.js';

const UNIQUE_VIOLATION_CODE = '23505';

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  const driverError = (
    error as QueryFailedError & { driverError?: { code?: string } }
  ).driverError;

  return driverError?.code === UNIQUE_VIOLATION_CODE;
}

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(CategoryEntity)
    private readonly categoryRepo: Repository<CategoryEntity>,

    private readonly i18n: I18nService,
  ) {}

  private async findCategoryById(id: string): Promise<CategoryEntity> {
    const category = await this.categoryRepo.findOne({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException(this.i18n.t('errors.category.notFound'));
    }

    return category;
  }

  // Soft-deleted rows are excluded by TypeORM, so this checks active rows only.
  private async assertSlugAvailable(
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const isSlugTaken = await this.categoryRepo.exists({
      where: excludeId ? { slug, id: Not(excludeId) } : { slug },
    });

    if (isSlugTaken) {
      throw new ConflictException(this.i18n.t('errors.category.slugInUse'));
    }
  }

  private async saveCategory(
    category: CategoryEntity,
  ): Promise<CategoryEntity> {
    try {
      return await this.categoryRepo.save(category);
    } catch (error) {
      // The partial unique index is the final guard against concurrent writes.
      if (isUniqueViolation(error)) {
        throw new ConflictException(this.i18n.t('errors.category.slugInUse'));
      }

      throw error;
    }
  }

  async create(createCategoryDto: CreateCategoryDto): Promise<CategoryEntity> {
    await this.assertSlugAvailable(createCategoryDto.slug);

    const category = this.categoryRepo.create({
      name_en: createCategoryDto.name_en,
      name_vi: createCategoryDto.name_vi,
      slug: createCategoryDto.slug,
      icon: createCategoryDto.icon,
      display_order: createCategoryDto.display_order,
    });

    return this.saveCategory(category);
  }

  async findAll(
    query: QueryCategoryDto,
  ): Promise<PaginationResult<CategoryEntity>> {
    const page = Number(query.page ?? 1);
    const limit = query.limit === undefined ? -1 : Number(query.limit);

    const qb = this.categoryRepo.createQueryBuilder('category');

    if (query.search) {
      qb.andWhere(
        '(category.name_en ILIKE :search OR category.name_vi ILIKE :search OR category.slug ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const sortBy = query.sort ?? query.sort_by ?? 'display_order';
    const sortOrder = (query.order ?? query.sort_order ?? 'ASC').toUpperCase();

    if (!(CATEGORY_SORT_FIELDS as readonly string[]).includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`category.${sortBy}`, sortOrder as 'ASC' | 'DESC');

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items,
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<CategoryEntity> {
    return this.findCategoryById(id);
  }

  async update(
    id: string,
    updateCategoryDto: UpdateCategoryDto,
  ): Promise<CategoryEntity> {
    const category = await this.findCategoryById(id);

    if (
      updateCategoryDto.slug !== undefined &&
      updateCategoryDto.slug !== category.slug
    ) {
      await this.assertSlugAvailable(updateCategoryDto.slug, category.id);
    }

    Object.assign(category, updateCategoryDto);

    return this.saveCategory(category);
  }

  async remove(id: string): Promise<null> {
    const category = await this.findCategoryById(id);

    await this.categoryRepo.softDelete(category.id);

    return null;
  }
}
