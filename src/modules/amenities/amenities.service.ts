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
import { CategoryEntity } from '../categories/entities/category.entity.js';
import { CreateAmenityDto } from './dto/create-amenity.dto.js';
import {
  AMENITY_SORT_FIELDS,
  QueryAmenityDto,
} from './dto/query-amenity.dto.js';
import { UpdateAmenityDto } from './dto/update-amenity.dto.js';
import { AmenityEntity } from './entities/amenity.entity.js';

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
export class AmenitiesService {
  constructor(
    @InjectRepository(AmenityEntity)
    private readonly amenityRepo: Repository<AmenityEntity>,

    @InjectRepository(CategoryEntity)
    private readonly categoryRepo: Repository<CategoryEntity>,

    private readonly i18n: I18nService,
  ) {}

  private async assertActiveCategory(categoryId: string): Promise<void> {
    const category = await this.categoryRepo.findOne({
      where: { id: categoryId },
    });

    if (!category) {
      throw new NotFoundException(this.i18n.t('errors.category.notFound'));
    }
  }

  private async assertSlugAvailable(
    slug: string,
    excludeId?: string,
  ): Promise<void> {
    const isSlugTaken = await this.amenityRepo.exists({
      where: excludeId ? { slug, id: Not(excludeId) } : { slug },
    });

    if (isSlugTaken) {
      throw new ConflictException(this.i18n.t('errors.amenity.slugInUse'));
    }
  }

  private amenityQuery() {
    return this.amenityRepo
      .createQueryBuilder('amenity')
      .innerJoinAndSelect('amenity.category', 'category')
      .andWhere('category.deleted_at IS NULL');
  }

  private async findAmenityById(id: string): Promise<AmenityEntity> {
    const amenity = await this.amenityQuery()
      .where('amenity.id = :id', { id })
      .getOne();

    if (!amenity) {
      throw new NotFoundException(this.i18n.t('errors.amenity.notFound'));
    }

    return amenity;
  }

  private async saveAmenity(amenity: AmenityEntity): Promise<AmenityEntity> {
    try {
      return await this.amenityRepo.save(amenity);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(this.i18n.t('errors.amenity.slugInUse'));
      }

      throw error;
    }
  }

  async create(createAmenityDto: CreateAmenityDto): Promise<AmenityEntity> {
    await this.assertActiveCategory(createAmenityDto.category_id);
    await this.assertSlugAvailable(createAmenityDto.slug);

    const amenity = this.amenityRepo.create({
      category_id: createAmenityDto.category_id,
      name_en: createAmenityDto.name_en,
      name_vi: createAmenityDto.name_vi,
      slug: createAmenityDto.slug,
      icon: createAmenityDto.icon,
    });

    const saved = await this.saveAmenity(amenity);

    return this.findAmenityById(saved.id);
  }

  async findAll(
    query: QueryAmenityDto,
  ): Promise<PaginationResult<AmenityEntity>> {
    const page = Number(query.page ?? 1);
    const limit = query.limit === undefined ? -1 : Number(query.limit);

    const qb = this.amenityQuery();

    if (query.search) {
      qb.andWhere(
        '(amenity.name_en ILIKE :search OR amenity.name_vi ILIKE :search OR amenity.slug ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.category_id) {
      qb.andWhere('amenity.category_id = :category_id', {
        category_id: query.category_id,
      });
    }

    const sortBy = query.sort ?? 'created_at';
    const sortOrder = (query.order ?? 'DESC').toUpperCase();

    if (!(AMENITY_SORT_FIELDS as readonly string[]).includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`amenity.${sortBy}`, sortOrder as 'ASC' | 'DESC');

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

  async findOne(id: string): Promise<AmenityEntity> {
    return this.findAmenityById(id);
  }

  async update(
    id: string,
    updateAmenityDto: UpdateAmenityDto,
  ): Promise<AmenityEntity> {
    const amenity = await this.findAmenityById(id);

    if (
      updateAmenityDto.category_id !== undefined &&
      updateAmenityDto.category_id !== amenity.category_id
    ) {
      await this.assertActiveCategory(updateAmenityDto.category_id);
    }

    if (
      updateAmenityDto.slug !== undefined &&
      updateAmenityDto.slug !== amenity.slug
    ) {
      await this.assertSlugAvailable(updateAmenityDto.slug, amenity.id);
    }

    Object.assign(amenity, updateAmenityDto);

    const saved = await this.saveAmenity(amenity);

    return this.findAmenityById(saved.id);
  }

  async remove(id: string): Promise<null> {
    const amenity = await this.findAmenityById(id);

    await this.amenityRepo.softDelete(amenity.id);

    return null;
  }
}
