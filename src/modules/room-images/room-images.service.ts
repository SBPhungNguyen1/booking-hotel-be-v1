import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { CreateRoomImageDto } from './dto/create-room-image.dto.js';
import { ReorderRoomImagesDto } from './dto/reorder-room-images.dto.js';
import { RoomImageResponseDto } from './dto/room-image-response.dto.js';
import { UpdateRoomImageDto } from './dto/update-room-image.dto.js';
import { RoomImageEntity } from './entities/room-image.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

// Room images follow the same room type management window as the Rooms module:
// editable while the hotel is prepared and after approval, frozen during review,
// and blocked while the hotel is suspended.
const EDITABLE_HOTEL_STATUSES: HotelStatus[] = [
  HotelStatus.DRAFT,
  HotelStatus.REJECTED,
  HotelStatus.APPROVED,
];

const IMAGE_ORDER = { display_order: 'ASC', created_at: 'ASC' } as const;

@Injectable()
export class RoomImagesService {
  constructor(
    @InjectRepository(RoomImageEntity)
    private readonly imageRepo: Repository<RoomImageEntity>,

    @InjectRepository(RoomEntity)
    private readonly roomRepo: Repository<RoomEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private assertPartnerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.roomImage.manageRequiresPartner'),
      );
    }
  }

  // user_id always comes from the verified JWT, never from the request body.
  private async resolvePartner(requester: Requester): Promise<PartnerEntity> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: requester.sub },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner;
  }

  // Ownership always goes through Hotel -> partner_id. Another partner's hotel
  // is reported as missing so ownership is not disclosed to callers.
  private async findOwnedHotel(
    hotelId: string,
    partnerId: string,
  ): Promise<HotelEntity> {
    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, partner_id: partnerId },
      select: { id: true, status: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  private assertHotelEditable(hotel: HotelEntity): void {
    if (!EDITABLE_HOTEL_STATUSES.includes(hotel.status)) {
      throw new BadRequestException(
        this.i18n.t('errors.roomImage.hotelNotEditable', {
          args: { status: hotel.status },
        }),
      );
    }
  }

  // The room type is always looked up through the route hotel, so a room type
  // id from another hotel is reported as missing.
  private async findRoomInHotel(
    hotelId: string,
    roomId: string,
  ): Promise<RoomEntity> {
    const room = await this.roomRepo.findOne({
      where: { id: roomId, hotel_id: hotelId },
    });

    if (!room) {
      throw new NotFoundException(this.i18n.t('errors.room.notFound'));
    }

    return room;
  }

  // Read access only needs ownership; edits also require an editable hotel.
  private async resolveOwnedRoom(
    hotelId: string,
    roomId: string,
    requester: Requester,
    requireEditable: boolean,
  ): Promise<RoomEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    if (requireEditable) {
      this.assertHotelEditable(hotel);
    }

    return this.findRoomInHotel(hotel.id, roomId);
  }

  private async findImageInRoom(
    roomId: string,
    imageId: string,
    manager: EntityManager = this.imageRepo.manager,
  ): Promise<RoomImageEntity> {
    const image = await manager.getRepository(RoomImageEntity).findOne({
      where: { id: imageId, room_type_id: roomId },
    });

    if (!image) {
      throw new NotFoundException(this.i18n.t('errors.roomImage.notFound'));
    }

    return image;
  }

  private async findImagesForRoom(roomId: string): Promise<RoomImageEntity[]> {
    return this.imageRepo.find({
      where: { room_type_id: roomId },
      order: IMAGE_ORDER,
    });
  }

  async findAll(
    hotelId: string,
    roomId: string,
    requester: Requester,
  ): Promise<RoomImageResponseDto[]> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, false);

    const images = await this.findImagesForRoom(room.id);

    return images.map((image) => RoomImageResponseDto.fromEntity(image));
  }

  async findOne(
    hotelId: string,
    roomId: string,
    imageId: string,
    requester: Requester,
  ): Promise<RoomImageResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, false);
    const image = await this.findImageInRoom(room.id, imageId);

    return RoomImageResponseDto.fromEntity(image);
  }

  async create(
    hotelId: string,
    roomId: string,
    dto: CreateRoomImageDto,
    requester: Requester,
  ): Promise<RoomImageResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    // room_type_id comes from the nested route, never from the request body.
    const image = this.imageRepo.create({
      room_type_id: room.id,
      image_url: dto.image_url,
      display_order: dto.display_order ?? 0,
    });

    return RoomImageResponseDto.fromEntity(await this.imageRepo.save(image));
  }

  async update(
    hotelId: string,
    roomId: string,
    imageId: string,
    dto: UpdateRoomImageDto,
    requester: Requester,
  ): Promise<RoomImageResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);
    const image = await this.findImageInRoom(room.id, imageId);

    if (dto.image_url !== undefined) {
      image.image_url = dto.image_url;
    }

    if (dto.display_order !== undefined) {
      image.display_order = dto.display_order;
    }

    return RoomImageResponseDto.fromEntity(await this.imageRepo.save(image));
  }

  async remove(
    hotelId: string,
    roomId: string,
    imageId: string,
    requester: Requester,
  ): Promise<null> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);
    const image = await this.findImageInRoom(room.id, imageId);

    // Soft delete only; the room type and hotel are untouched.
    await this.imageRepo.softDelete(image.id);

    return null;
  }

  async reorder(
    hotelId: string,
    roomId: string,
    dto: ReorderRoomImagesDto,
    requester: Requester,
  ): Promise<RoomImageResponseDto[]> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    const ids = dto.items.map((item) => item.id);

    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        this.i18n.t('errors.roomImage.duplicateIds'),
      );
    }

    // All supplied ids must belong to this room type. Anything else aborts the
    // transaction, so a reorder is never partially applied.
    return this.imageRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RoomImageEntity);

      const images = await repo.find({
        where: { id: In(ids), room_type_id: room.id },
      });

      if (images.length !== ids.length) {
        throw new NotFoundException(this.i18n.t('errors.roomImage.notFound'));
      }

      for (const item of dto.items) {
        const image = images.find((candidate) => candidate.id === item.id);

        // The count check above guarantees a match here.
        if (image) {
          image.display_order = item.display_order;
        }
      }

      await repo.save(images);

      const updated = await repo.find({
        where: { room_type_id: room.id },
        order: IMAGE_ORDER,
      });

      return updated.map((image) => RoomImageResponseDto.fromEntity(image));
    });
  }
}
