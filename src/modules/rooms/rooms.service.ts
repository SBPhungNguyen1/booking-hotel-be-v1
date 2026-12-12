import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomImageResponseDto } from '../room-images/dto/room-image-response.dto.js';
import { RoomImageEntity } from '../room-images/entities/room-image.entity.js';
import { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';
import { CreateRoomDto } from './dto/create-room.dto.js';
import {
  PUBLIC_ROOM_SORT_FIELDS,
  QueryPublicRoomDto,
} from './dto/query-public-room.dto.js';
import { QueryRoomDto, ROOM_SORT_FIELDS } from './dto/query-room.dto.js';
import { UpdateRoomDto } from './dto/update-room.dto.js';
import { RoomEntity } from './entities/room.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

export type RoomWithImages = Omit<RoomEntity, 'images'> & {
  images: RoomImageResponseDto[];
};

// Approval is a platform-eligibility decision, not a management lock. Partners
// keep configuring rooms while the hotel is being prepared (DRAFT/REJECTED) and
// after it is approved. PENDING_APPROVAL freezes changes during review, and
// SUSPENDED removes the hotel from operation.
const EDITABLE_HOTEL_STATUSES: HotelStatus[] = [
  HotelStatus.DRAFT,
  HotelStatus.REJECTED,
  HotelStatus.APPROVED,
];

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(RoomEntity)
    private readonly roomRepo: Repository<RoomEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(PartnerEntity)
    private readonly partnerRepo: Repository<PartnerEntity>,

    @InjectRepository(RoomImageEntity)
    private readonly imageRepo: Repository<RoomImageEntity>,

    @InjectRepository(RoomInventoryEntity)
    private readonly inventoryRepo: Repository<RoomInventoryEntity>,

    private readonly i18n: I18nService,
  ) {}

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private assertPartnerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.room.manageRequiresPartner'),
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
        this.i18n.t('errors.room.hotelNotEditable', {
          args: { status: hotel.status },
        }),
      );
    }
  }

  private async findRoomInHotel(
    hotelId: string,
    roomId: string,
  ): Promise<RoomEntity> {
    // Soft-deleted room types are excluded by TypeORM.
    const room = await this.roomRepo.findOne({
      where: { id: roomId, hotel_id: hotelId },
    });

    if (!room) {
      throw new NotFoundException(this.i18n.t('errors.room.notFound'));
    }

    return room;
  }

  private async findPublicHotel(hotelId: string): Promise<HotelEntity> {
    // Excludes DRAFT/PENDING/REJECTED/SUSPENDED and soft-deleted hotels.
    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    return hotel;
  }

  // Images are loaded for every returned room type in one extra query, keyed
  // by room_type_id, instead of one query per room type.
  private async loadImagesForRooms(
    roomIds: string[],
  ): Promise<Map<string, RoomImageResponseDto[]>> {
    const imagesByRoom = new Map<string, RoomImageResponseDto[]>();

    if (roomIds.length === 0) {
      return imagesByRoom;
    }

    const images = await this.imageRepo.find({
      where: { room_type_id: In(roomIds) },
      order: { display_order: 'ASC', created_at: 'ASC' },
    });

    for (const image of images) {
      const roomImages = imagesByRoom.get(image.room_type_id);
      const response = RoomImageResponseDto.fromEntity(image);

      if (roomImages) {
        roomImages.push(response);
      } else {
        imagesByRoom.set(image.room_type_id, [response]);
      }
    }

    return imagesByRoom;
  }

  private async attachImages(rooms: RoomEntity[]): Promise<void> {
    if (rooms.length === 0) {
      return;
    }

    const imagesByRoom = await this.loadImagesForRooms(
      rooms.map((room) => room.id),
    );

    for (const room of rooms) {
      (room as RoomWithImages).images = imagesByRoom.get(room.id) ?? [];
    }
  }

  private async attachImagesToRoom(room: RoomEntity): Promise<void> {
    await this.attachImages([room]);
  }

  private paginationParams(query: QueryRoomDto): {
    page: number;
    limit: number;
  } {
    return {
      page: query.page === undefined ? 1 : Number(query.page),
      limit: query.limit === undefined ? -1 : Number(query.limit),
    };
  }

  private async paginate<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    page: number,
    limit: number,
  ): Promise<PaginationResult<T>> {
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

  private applySort(
    qb: SelectQueryBuilder<RoomEntity>,
    query: QueryRoomDto,
    allowedFields: readonly string[],
  ): void {
    const sortBy = query.sort_by ?? 'created_at';
    const sortOrder = (query.sort_order ?? 'DESC').toUpperCase();

    if (!allowedFields.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    if (!['ASC', 'DESC'].includes(sortOrder)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`room.${sortBy}`, sortOrder as 'ASC' | 'DESC');
  }

  private applyKeywordFilter(
    qb: SelectQueryBuilder<RoomEntity>,
    query: QueryRoomDto,
  ): void {
    if (query.keyword) {
      qb.andWhere('room.name ILIKE :keyword', {
        keyword: `%${query.keyword}%`,
      });
    }
  }

  private applyRoomFilters(
    qb: SelectQueryBuilder<RoomEntity>,
    query: QueryRoomDto,
  ): void {
    this.applyKeywordFilter(qb, query);

    if (query.is_active !== undefined) {
      qb.andWhere('room.is_active = :is_active', {
        is_active: query.is_active,
      });
    }
  }

  private applyPublicFilters(
    qb: SelectQueryBuilder<RoomEntity>,
    query: QueryPublicRoomDto,
  ): void {
    if (query.max_adults !== undefined) {
      qb.andWhere('room.max_adults = :max_adults', {
        max_adults: query.max_adults,
      });
    }

    if (query.max_children !== undefined) {
      qb.andWhere('room.max_children = :max_children', {
        max_children: query.max_children,
      });
    }

    if (query.bed_type) {
      qb.andWhere('room.bed_type ILIKE :bed_type', {
        bed_type: query.bed_type,
      });
    }
  }

  // Reducing the room type capacity cannot invalidate an existing future daily
  // inventory: a day whose total or reserved rooms exceed the new configured
  // capacity would become inconsistent. Historical dates are deliberately not
  // rewritten or checked.
  private async assertCapacityCompatible(
    room: RoomEntity,
    nextTotalRooms: number,
  ): Promise<void> {
    if (nextTotalRooms >= room.total_rooms) {
      return;
    }

    const hasIncompatibleInventory = await this.inventoryRepo
      .createQueryBuilder('inventory')
      .where('inventory.room_type_id = :room_type_id', {
        room_type_id: room.id,
      })
      .andWhere('inventory.date >= CURRENT_DATE')
      .andWhere(
        '(inventory.total_rooms > :next_total OR inventory.reserved_rooms > :next_total)',
        { next_total: nextTotalRooms },
      )
      .getExists();

    if (hasIncompatibleInventory) {
      throw new BadRequestException(
        this.i18n.t('errors.room.inventoryCapacityConflict', {
          args: { total: nextTotalRooms },
        }),
      );
    }
  }

  private applyUpdateFields(room: RoomEntity, dto: UpdateRoomDto): void {
    if (dto.name !== undefined) room.name = dto.name;
    if (dto.description !== undefined) {
      room.description = dto.description ?? null;
    }
    if (dto.max_adults !== undefined) room.max_adults = dto.max_adults;
    if (dto.max_children !== undefined) room.max_children = dto.max_children;
    if (dto.bed_type !== undefined) room.bed_type = dto.bed_type ?? null;
    if (dto.room_size !== undefined) room.room_size = dto.room_size ?? null;
    if (dto.total_rooms !== undefined) room.total_rooms = dto.total_rooms;
    if (dto.base_price !== undefined) room.base_price = dto.base_price;
    if (dto.currency !== undefined) room.currency = dto.currency;
  }

  private async setActive(
    hotelId: string,
    roomId: string,
    isActive: boolean,
    requester: Requester,
  ): Promise<RoomEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    this.assertHotelEditable(hotel);

    const room = await this.findRoomInHotel(hotel.id, roomId);
    room.is_active = isActive;

    return this.roomRepo.save(room);
  }

  // ---------------------------------------------------------------------------
  // Partner room type management
  // ---------------------------------------------------------------------------

  async create(
    hotelId: string,
    dto: CreateRoomDto,
    requester: Requester,
  ): Promise<RoomEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    this.assertHotelEditable(hotel);

    // hotel_id comes from the route and is_active keeps the entity default.
    const room = this.roomRepo.create({
      hotel_id: hotel.id,
      name: dto.name,
      description: dto.description ?? null,
      max_adults: dto.max_adults,
      max_children: dto.max_children ?? 0,
      bed_type: dto.bed_type ?? null,
      room_size: dto.room_size ?? null,
      total_rooms: dto.total_rooms,
      base_price: dto.base_price,
      currency: dto.currency ?? 'VND',
    });

    return this.roomRepo.save(room);
  }

  async findAllForHotel(
    hotelId: string,
    query: QueryRoomDto,
    requester: Requester,
  ): Promise<PaginationResult<RoomWithImages>> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    const qb = this.roomRepo
      .createQueryBuilder('room')
      .where('room.hotel_id = :hotel_id', { hotel_id: hotel.id });

    this.applyRoomFilters(qb, query);
    this.applySort(qb, query, ROOM_SORT_FIELDS);

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    await this.attachImages(result.items);

    return result as unknown as PaginationResult<RoomWithImages>;
  }

  async findOneForHotel(
    hotelId: string,
    roomId: string,
    requester: Requester,
  ): Promise<RoomWithImages> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    const room = await this.findRoomInHotel(hotel.id, roomId);
    await this.attachImagesToRoom(room);

    return room as RoomWithImages;
  }

  async update(
    hotelId: string,
    roomId: string,
    dto: UpdateRoomDto,
    requester: Requester,
  ): Promise<RoomEntity> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    this.assertHotelEditable(hotel);

    const room = await this.findRoomInHotel(hotel.id, roomId);

    if (dto.total_rooms !== undefined) {
      await this.assertCapacityCompatible(room, dto.total_rooms);
    }

    this.applyUpdateFields(room, dto);

    return this.roomRepo.save(room);
  }

  async remove(
    hotelId: string,
    roomId: string,
    requester: Requester,
  ): Promise<null> {
    this.assertPartnerRole(requester);
    const partner = await this.resolvePartner(requester);
    const hotel = await this.findOwnedHotel(hotelId, partner.id);

    this.assertHotelEditable(hotel);

    const room = await this.findRoomInHotel(hotel.id, roomId);

    // Soft delete only; other room types and the parent hotel are untouched.
    await this.roomRepo.softDelete(room.id);

    return null;
  }

  activate(
    hotelId: string,
    roomId: string,
    requester: Requester,
  ): Promise<RoomEntity> {
    return this.setActive(hotelId, roomId, true, requester);
  }

  deactivate(
    hotelId: string,
    roomId: string,
    requester: Requester,
  ): Promise<RoomEntity> {
    return this.setActive(hotelId, roomId, false, requester);
  }

  // ---------------------------------------------------------------------------
  // Public room type discovery
  // ---------------------------------------------------------------------------

  async findPublicAll(
    hotelId: string,
    query: QueryPublicRoomDto,
  ): Promise<PaginationResult<RoomWithImages>> {
    await this.findPublicHotel(hotelId);

    // The hotel is already verified as approved, and TypeORM excludes
    // soft-deleted room types from the main alias.
    const qb = this.roomRepo
      .createQueryBuilder('room')
      .where('room.hotel_id = :hotel_id', { hotel_id: hotelId })
      .andWhere('room.is_active = :is_active', { is_active: true });

    // Public listings never accept an is_active override; only active room
    // types of the approved hotel are visible.
    this.applyKeywordFilter(qb, query);
    this.applyPublicFilters(qb, query);
    this.applySort(qb, query, PUBLIC_ROOM_SORT_FIELDS);

    const { page, limit } = this.paginationParams(query);

    const result = await this.paginate(qb, page, limit);
    // Images are attached only to room types of the already approved hotel that
    // passed the is_active filter above.
    await this.attachImages(result.items);

    return result as unknown as PaginationResult<RoomWithImages>;
  }

  async findPublicOne(
    hotelId: string,
    roomId: string,
  ): Promise<RoomWithImages> {
    await this.findPublicHotel(hotelId);

    const room = await this.roomRepo.findOne({
      where: { id: roomId, hotel_id: hotelId, is_active: true },
    });

    if (!room) {
      throw new NotFoundException(this.i18n.t('errors.room.notFound'));
    }

    await this.attachImagesToRoom(room);

    return room as RoomWithImages;
  }
}
