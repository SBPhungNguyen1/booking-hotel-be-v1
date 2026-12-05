import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { CreateHotelImageDto } from './dto/create-hotel-image.dto.js';
import { HotelImageResponseDto } from './dto/hotel-image-response.dto.js';
import { UpdateHotelImageDto } from './dto/update-hotel-image.dto.js';
import { HotelImageEntity } from './entities/hotel-image.entity.js';

const UNIQUE_VIOLATION_CODE = '23505';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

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
export class HotelImagesService {
  constructor(
    @InjectRepository(HotelImageEntity)
    private readonly imageRepo: Repository<HotelImageEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  // Ownership is always resolved from the verified JWT through
  // Hotel -> PartnerProfile -> User. Nothing from the request body is used.
  private async findPartnerFor(
    requester: Requester,
  ): Promise<PartnerEntity | null> {
    return this.partnerRepo.findOne({ where: { user_id: requester.sub } });
  }

  private async assertCanManageHotel(
    hotelId: string,
    requester: Requester,
  ): Promise<void> {
    if (this.hasRole(requester, RoleEnum.ADMIN)) {
      const hotel = await this.hotelRepo.findOne({
        where: { id: hotelId },
        select: { id: true },
      });

      if (!hotel) {
        throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
      }

      return;
    }

    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.hotelImage.manageForbidden'),
      );
    }

    const partner = await this.findPartnerFor(requester);

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, partner_id: partner.id },
      select: { id: true },
    });

    // Another partner's hotel is reported as missing so ownership is not
    // disclosed to callers.
    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }
  }

  // Reads are additive: ADMIN sees any hotel, a PARTNER sees its own hotel in
  // any lifecycle status, and every caller keeps the public view of an
  // approved hotel. Anything else is reported as missing so ownership and the
  // existence of private hotels are not disclosed.
  private async assertCanViewHotel(
    hotelId: string,
    requester?: Requester,
  ): Promise<void> {
    if (requester && this.hasRole(requester, RoleEnum.ADMIN)) {
      const hotel = await this.hotelRepo.findOne({
        where: { id: hotelId },
        select: { id: true },
      });

      if (!hotel) {
        throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
      }

      return;
    }

    if (requester && this.hasRole(requester, RoleEnum.PARTNER)) {
      const partner = await this.findPartnerFor(requester);

      if (partner) {
        const ownedHotel = await this.hotelRepo.findOne({
          where: { id: hotelId, partner_id: partner.id },
          select: { id: true },
        });

        if (ownedHotel) {
          return;
        }
      }
    }

    const publicHotel = await this.hotelRepo.findOne({
      where: { id: hotelId, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!publicHotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }
  }

  private async findHotelImage(
    hotelId: string,
    imageId: string,
    manager: EntityManager = this.imageRepo.manager,
  ): Promise<HotelImageEntity> {
    const image = await manager.getRepository(HotelImageEntity).findOne({
      where: { id: imageId, hotel_id: hotelId },
    });

    if (!image) {
      throw new NotFoundException(this.i18n.t('errors.hotelImage.notFound'));
    }

    return image;
  }

  private async unsetCurrentThumbnail(
    manager: EntityManager,
    hotelId: string,
  ): Promise<void> {
    await manager
      .getRepository(HotelImageEntity)
      .update(
        { hotel_id: hotelId, is_thumbnail: true },
        { is_thumbnail: false },
      );
  }

  private async runImageTransaction<T>(
    callback: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.imageRepo.manager.transaction(callback);
    } catch (error) {
      // The partial unique index on (hotel_id) WHERE is_thumbnail = true can
      // reject a concurrent thumbnail switch. Never leak the raw DB error.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.hotelImage.thumbnailConflict'),
        );
      }

      throw error;
    }
  }

  async findAll(
    hotelId: string,
    requester?: Requester,
  ): Promise<HotelImageResponseDto[]> {
    await this.assertCanViewHotel(hotelId, requester);

    // Soft-deleted images are excluded by TypeORM's default delete-date
    // filter, so normal listings only contain active rows.
    const images = await this.imageRepo.find({
      where: { hotel_id: hotelId },
      order: { display_order: 'ASC' },
    });

    return images.map((image) => HotelImageResponseDto.fromEntity(image));
  }

  async create(
    hotelId: string,
    dto: CreateHotelImageDto,
    requester: Requester,
  ): Promise<HotelImageResponseDto> {
    await this.assertCanManageHotel(hotelId, requester);

    return this.runImageTransaction(async (manager) => {
      const repo = manager.getRepository(HotelImageEntity);

      if (dto.is_thumbnail === true) {
        await this.unsetCurrentThumbnail(manager, hotelId);
      }

      const image = repo.create({
        hotel_id: hotelId,
        image_url: dto.image_url,
        is_thumbnail: dto.is_thumbnail ?? false,
        display_order: dto.display_order ?? 0,
      });

      return HotelImageResponseDto.fromEntity(await repo.save(image));
    });
  }

  async update(
    hotelId: string,
    imageId: string,
    dto: UpdateHotelImageDto,
    requester: Requester,
  ): Promise<HotelImageResponseDto> {
    await this.assertCanManageHotel(hotelId, requester);

    const image = await this.findHotelImage(hotelId, imageId);

    if (dto.image_url !== undefined) {
      image.image_url = dto.image_url;
    }

    if (dto.display_order !== undefined) {
      image.display_order = dto.display_order;
    }

    return HotelImageResponseDto.fromEntity(await this.imageRepo.save(image));
  }

  async setThumbnail(
    hotelId: string,
    imageId: string,
    requester: Requester,
  ): Promise<HotelImageResponseDto> {
    await this.assertCanManageHotel(hotelId, requester);

    return this.runImageTransaction(async (manager) => {
      const repo = manager.getRepository(HotelImageEntity);
      const image = await this.findHotelImage(hotelId, imageId, manager);

      await this.unsetCurrentThumbnail(manager, hotelId);

      image.is_thumbnail = true;

      return HotelImageResponseDto.fromEntity(await repo.save(image));
    });
  }

  async remove(
    hotelId: string,
    imageId: string,
    requester: Requester,
  ): Promise<null> {
    await this.assertCanManageHotel(hotelId, requester);

    await this.runImageTransaction(async (manager) => {
      const repo = manager.getRepository(HotelImageEntity);
      const image = await this.findHotelImage(hotelId, imageId, manager);
      const wasThumbnail = image.is_thumbnail;

      // Clear the flag before the soft delete so the partial unique index does
      // not keep treating the deleted row as the active thumbnail.
      if (wasThumbnail) {
        image.is_thumbnail = false;
        await repo.save(image);
      }

      await repo.softDelete(image.id);

      if (!wasThumbnail) {
        return;
      }

      const nextThumbnail = await repo.findOne({
        where: { hotel_id: hotelId },
        order: { display_order: 'ASC' },
      });

      if (nextThumbnail) {
        nextThumbnail.is_thumbnail = true;
        await repo.save(nextThumbnail);
      }
    });

    return null;
  }
}
