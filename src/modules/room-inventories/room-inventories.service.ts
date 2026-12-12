import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  QueryFailedError,
  Repository,
} from 'typeorm';
import type { EntityManager, FindOptionsWhere } from 'typeorm';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import {
  compareCalendarDates,
  enumerateCalendarDates,
  isValidCalendarDate,
} from '../../common/utils/calendar-date.util.js';
import { resolveStayNights } from '../../common/utils/stay-date.util.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import {
  AvailabilityCheckResponseDto,
  AvailabilityItemResponseDto,
} from './dto/availability-check-response.dto.js';
import { BulkCreateRoomInventoryDto } from './dto/bulk-create-room-inventory.dto.js';
import { CheckAvailabilityDto } from './dto/check-availability.dto.js';
import { BulkCreateRoomInventoryResponseDto } from './dto/bulk-create-room-inventory-response.dto.js';
import { CreateRoomInventoryDto } from './dto/create-room-inventory.dto.js';
import { PublicRoomAvailabilityResponseDto } from './dto/public-room-availability-response.dto.js';
import { QueryPublicAvailabilityDto } from './dto/query-public-availability.dto.js';
import { QueryRoomInventoriesDto } from './dto/query-room-inventories.dto.js';
import { RoomInventoryResponseDto } from './dto/room-inventory-response.dto.js';
import { UpdateRoomInventoryDto } from './dto/update-room-inventory.dto.js';
import { RoomInventoryEntity } from './entities/room-inventory.entity.js';
import {
  MAX_ROOM_INVENTORY_RANGE_DAYS,
  ROOM_INVENTORY_PRICE_PATTERN,
} from './room-inventory.constants.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

const UNIQUE_VIOLATION_CODE = '23505';

// Daily inventory is part of the hotel's operational configuration. An approved
// hotel stays sellable and must remain manageable by its owning Partner;
// PENDING_APPROVAL freezes changes during review and SUSPENDED removes it from
// operation.
const EDITABLE_HOTEL_STATUSES: HotelStatus[] = [
  HotelStatus.DRAFT,
  HotelStatus.REJECTED,
  HotelStatus.APPROVED,
];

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
export class RoomInventoriesService {
  constructor(
    @InjectRepository(RoomInventoryEntity)
    private readonly inventoryRepo: Repository<RoomInventoryEntity>,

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
        this.i18n.t('errors.roomInventory.manageRequiresPartner'),
      );
    }
  }

  private async resolvePartner(requester: Requester): Promise<PartnerEntity> {
    const partner = await this.partnerRepo.findOne({
      where: { user_id: requester.sub },
    });

    if (!partner) {
      throw new NotFoundException(this.i18n.t('errors.partner.notFound'));
    }

    return partner;
  }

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
        this.i18n.t('errors.roomInventory.hotelNotEditable', {
          args: { status: hotel.status },
        }),
      );
    }
  }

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

  // ---------------------------------------------------------------------------
  // Business validation
  // ---------------------------------------------------------------------------

  private assertDate(value: string): void {
    if (!isValidCalendarDate(value)) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidDate', {
          args: { date: value },
        }),
      );
    }
  }

  private assertQueryRange(startDate?: string, endDate?: string): void {
    if (startDate !== undefined) {
      this.assertDate(startDate);
    }

    if (endDate !== undefined) {
      this.assertDate(endDate);
    }

    if (startDate === undefined || endDate === undefined) {
      return;
    }

    this.assertDateRange(startDate, endDate);
  }

  private assertDateRange(startDate: string, endDate: string): void {
    if (compareCalendarDates(startDate, endDate) > 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidDateRange'),
      );
    }

    const dates = enumerateCalendarDates(
      startDate,
      endDate,
      MAX_ROOM_INVENTORY_RANGE_DAYS + 1,
    );

    if (dates.length > MAX_ROOM_INVENTORY_RANGE_DAYS) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.rangeTooLarge', {
          args: { max: MAX_ROOM_INVENTORY_RANGE_DAYS },
        }),
      );
    }
  }

  private resolveInclusiveRange(startDate: string, endDate: string): string[] {
    this.assertDate(startDate);
    this.assertDate(endDate);
    this.assertDateRange(startDate, endDate);

    return enumerateCalendarDates(
      startDate,
      endDate,
      MAX_ROOM_INVENTORY_RANGE_DAYS,
    );
  }

  private assertQuantity(
    totalRooms: number,
    reservedRooms: number,
    roomCapacity: number,
  ): void {
    if (!Number.isInteger(totalRooms) || totalRooms < 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidTotalRooms'),
      );
    }

    if (!Number.isInteger(reservedRooms) || reservedRooms < 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidReservedRooms'),
      );
    }

    if (reservedRooms > totalRooms) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.reservedExceedsTotal'),
      );
    }

    if (totalRooms > roomCapacity) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.exceedsRoomCapacity', {
          args: { capacity: roomCapacity },
        }),
      );
    }
  }

  // Reservations are owned by the booking flow. The DTO already restricts this
  // field, and the service repeats the check so a direct caller cannot inject
  // reservations either.
  private assertNoPartnerReservedRooms(reservedRooms?: number): void {
    if (reservedRooms !== undefined && reservedRooms !== 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.cannotModifyReserved'),
      );
    }
  }

  private assertPrice(pricePerNight: string): void {
    if (!ROOM_INVENTORY_PRICE_PATTERN.test(pricePerNight)) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidPrice'),
      );
    }
  }

  private toResponse(
    inventory: RoomInventoryEntity,
    currency: string,
  ): RoomInventoryResponseDto {
    return RoomInventoryResponseDto.fromEntity(inventory, currency);
  }

  private async findInventoryInRoom(
    roomId: string,
    inventoryId: string,
    manager?: EntityManager,
  ): Promise<RoomInventoryEntity> {
    const repo = manager
      ? manager.getRepository(RoomInventoryEntity)
      : this.inventoryRepo;

    const inventory = await repo.findOne({
      where: { id: inventoryId, room_type_id: roomId },
    });

    if (!inventory) {
      throw new NotFoundException(this.i18n.t('errors.roomInventory.notFound'));
    }

    return inventory;
  }

  // ---------------------------------------------------------------------------
  // Partner inventory management
  // ---------------------------------------------------------------------------

  async create(
    hotelId: string,
    roomId: string,
    dto: CreateRoomInventoryDto,
    requester: Requester,
  ): Promise<RoomInventoryResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    this.assertDate(dto.date);
    this.assertQuantity(
      dto.total_rooms,
      dto.reserved_rooms ?? 0,
      room.total_rooms,
    );
    this.assertNoPartnerReservedRooms(dto.reserved_rooms);
    this.assertPrice(dto.price_per_night);

    const values: Pick<
      RoomInventoryEntity,
      | 'room_type_id'
      | 'date'
      | 'total_rooms'
      | 'reserved_rooms'
      | 'price_per_night'
      | 'is_closed'
    > = {
      room_type_id: room.id,
      date: dto.date,
      total_rooms: dto.total_rooms,
      reserved_rooms: dto.reserved_rooms ?? 0,
      price_per_night: dto.price_per_night,
      is_closed: dto.is_closed ?? false,
    };

    try {
      return await this.inventoryRepo.manager.transaction(async (manager) => {
        const repo = manager.getRepository(RoomInventoryEntity);

        const existing = await repo.findOne({
          where: { room_type_id: room.id, date: dto.date },
          withDeleted: true,
        });

        if (existing && !existing.deleted_at) {
          throw new ConflictException(
            this.i18n.t('errors.roomInventory.alreadyExists', {
              args: { date: dto.date },
            }),
          );
        }

        if (existing) {
          await repo.restore(existing.id);
          existing.deleted_at = undefined;
          Object.assign(existing, values);

          return this.toResponse(await repo.save(existing), room.currency);
        }

        return this.toResponse(
          await repo.save(repo.create(values)),
          room.currency,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.roomInventory.alreadyExists', {
            args: { date: dto.date },
          }),
        );
      }

      throw error;
    }
  }

  async bulkCreate(
    hotelId: string,
    roomId: string,
    dto: BulkCreateRoomInventoryDto,
    requester: Requester,
  ): Promise<BulkCreateRoomInventoryResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    const dates = this.resolveInclusiveRange(dto.start_date, dto.end_date);
    this.assertQuantity(dto.total_rooms, 0, room.total_rooms);
    this.assertPrice(dto.price_per_night);

    const values = {
      room_type_id: room.id,
      total_rooms: dto.total_rooms,
      reserved_rooms: 0,
      price_per_night: dto.price_per_night,
      is_closed: dto.is_closed ?? false,
    };

    try {
      const saved = await this.inventoryRepo.manager.transaction(
        async (manager) => {
          const repo = manager.getRepository(RoomInventoryEntity);

          const existing = await repo.find({
            where: {
              room_type_id: room.id,
              date: Between(dates[0], dates[dates.length - 1]),
            },
            withDeleted: true,
          });

          const active = existing.filter((item) => !item.deleted_at);

          if (active.length > 0) {
            throw new ConflictException(
              this.i18n.t('errors.roomInventory.bulkAlreadyExists'),
            );
          }

          const deletedByDate = new Map(
            existing.map((item) => [item.date, item]),
          );
          const records: RoomInventoryEntity[] = [];

          for (const date of dates) {
            const deleted = deletedByDate.get(date);

            if (deleted) {
              await repo.restore(deleted.id);
              deleted.deleted_at = undefined;
              Object.assign(deleted, values, { date });
              records.push(deleted);
            } else {
              records.push(repo.create({ ...values, date }));
            }
          }

          const result = await repo.save(records);

          return result.sort((a, b) => compareCalendarDates(a.date, b.date));
        },
      );

      return {
        created_count: saved.length,
        items: saved.map((item) => this.toResponse(item, room.currency)),
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          this.i18n.t('errors.roomInventory.bulkAlreadyExists'),
        );
      }

      throw error;
    }
  }

  async findAll(
    hotelId: string,
    roomId: string,
    query: QueryRoomInventoriesDto,
    requester: Requester,
  ): Promise<RoomInventoryResponseDto[]> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, false);

    this.assertQueryRange(query.start_date, query.end_date);

    const where: FindOptionsWhere<RoomInventoryEntity> = {
      room_type_id: room.id,
    };

    if (query.start_date !== undefined && query.end_date !== undefined) {
      where.date = Between(query.start_date, query.end_date);
    } else if (query.start_date !== undefined) {
      where.date = MoreThanOrEqual(query.start_date);
    } else if (query.end_date !== undefined) {
      where.date = LessThanOrEqual(query.end_date);
    }

    const inventories = await this.inventoryRepo.find({
      where,
      order: { date: 'ASC' },
    });

    return inventories.map((item) => this.toResponse(item, room.currency));
  }

  async findOneByDate(
    hotelId: string,
    roomId: string,
    date: string,
    requester: Requester,
  ): Promise<RoomInventoryResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, false);

    this.assertDate(date);

    const inventory = await this.inventoryRepo.findOne({
      where: { room_type_id: room.id, date },
    });

    if (!inventory) {
      throw new NotFoundException(this.i18n.t('errors.roomInventory.notFound'));
    }

    return this.toResponse(inventory, room.currency);
  }

  async findOne(
    hotelId: string,
    roomId: string,
    inventoryId: string,
    requester: Requester,
  ): Promise<RoomInventoryResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, false);
    const inventory = await this.findInventoryInRoom(room.id, inventoryId);

    return this.toResponse(inventory, room.currency);
  }

  async update(
    hotelId: string,
    roomId: string,
    inventoryId: string,
    dto: UpdateRoomInventoryDto,
    requester: Requester,
  ): Promise<RoomInventoryResponseDto> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    // The row is locked so two concurrent updates cannot leave
    // reserved_rooms > total_rooms or exceed the room type capacity.
    return this.inventoryRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RoomInventoryEntity);
      const inventory = await repo.findOne({
        where: { id: inventoryId, room_type_id: room.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!inventory) {
        throw new NotFoundException(
          this.i18n.t('errors.roomInventory.notFound'),
        );
      }

      const nextTotal =
        dto.total_rooms === undefined ? inventory.total_rooms : dto.total_rooms;
      const nextPrice =
        dto.price_per_night === undefined
          ? inventory.price_per_night
          : dto.price_per_night;
      const nextClosed =
        dto.is_closed === undefined ? inventory.is_closed : dto.is_closed;

      // reserved_rooms is never read from the DTO, so it cannot be changed
      // through this endpoint.
      this.assertQuantity(
        nextTotal,
        inventory.reserved_rooms,
        room.total_rooms,
      );
      this.assertPrice(nextPrice);

      inventory.total_rooms = nextTotal;
      inventory.price_per_night = nextPrice;
      inventory.is_closed = nextClosed;

      return this.toResponse(await repo.save(inventory), room.currency);
    });
  }

  async remove(
    hotelId: string,
    roomId: string,
    inventoryId: string,
    requester: Requester,
  ): Promise<null> {
    const room = await this.resolveOwnedRoom(hotelId, roomId, requester, true);

    await this.inventoryRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(RoomInventoryEntity);
      const inventory = await repo.findOne({
        where: { id: inventoryId, room_type_id: room.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!inventory) {
        throw new NotFoundException(
          this.i18n.t('errors.roomInventory.notFound'),
        );
      }

      if (inventory.reserved_rooms > 0) {
        throw new ConflictException(
          this.i18n.t('errors.roomInventory.cannotDeleteWithReservations'),
        );
      }

      // Soft delete only; the room type and other dates are untouched.
      await repo.softDelete(inventory.id);
    });

    return null;
  }

  // Read-only lookup used by quote and availability calculations. It never
  // locks or mutates inventory; booking creation revalidates under a lock.
  async findForDates(
    roomTypeId: string,
    dates: string[],
  ): Promise<RoomInventoryEntity[]> {
    if (dates.length === 0) {
      return [];
    }

    return this.inventoryRepo.find({
      where: { room_type_id: roomTypeId, date: In(dates) },
      order: { date: 'ASC' },
    });
  }

  // ---------------------------------------------------------------------------
  // Aggregate availability check
  // ---------------------------------------------------------------------------

  // Validates a whole stay for several room types without mutating anything.
  // Booking creation ignores this result and revalidates under a row lock.
  async checkAvailability(
    dto: CheckAvailabilityDto,
  ): Promise<AvailabilityCheckResponseDto> {
    if (dto.items.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.itemsRequired'),
      );
    }

    const nights = resolveStayNights(dto.check_in_date, dto.check_out_date);

    if (nights.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidDateRange'),
      );
    }

    const hotel = await this.hotelRepo.findOne({
      where: { id: dto.hotel_id, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    const uniqueRoomIds = [
      ...new Set(dto.items.map((item) => item.room_type_id)),
    ];

    if (uniqueRoomIds.length !== dto.items.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.duplicateRoomType'),
      );
    }

    const rooms = await this.roomRepo.find({
      where: {
        id: In(uniqueRoomIds),
        hotel_id: hotel.id,
        is_active: true,
      },
    });

    if (rooms.length !== uniqueRoomIds.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.roomNotEligible'),
      );
    }

    const roomById = new Map(rooms.map((room) => [room.id, room]));
    const items: AvailabilityItemResponseDto[] = [];
    let isAvailable = true;

    for (const item of dto.items) {
      const room = roomById.get(item.room_type_id);

      if (!room) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.roomNotEligible'),
        );
      }

      if (item.adults !== undefined) {
        const maxAdults = room.max_adults * item.quantity;
        const maxChildren = room.max_children * item.quantity;

        if (
          item.adults > maxAdults ||
          (item.children ?? 0) > maxChildren
        ) {
          throw new BadRequestException(
            this.i18n.t('errors.booking.occupancyExceeded', {
              args: { room: room.name, maxAdults, maxChildren },
            }),
          );
        }
      }

      const inventories = await this.findForDates(room.id, nights);
      const byDate = new Map(
        inventories.map((inventory) => [inventory.date, inventory]),
      );

      let itemAvailable = true;
      let minAvailable = Number.MAX_SAFE_INTEGER;

      const nightBreakdown = nights.map((date) => {
        const inventory = byDate.get(date);
        const availableRooms = inventory
          ? Math.max(0, inventory.total_rooms - inventory.reserved_rooms)
          : 0;
        const bookable =
          inventory !== undefined &&
          !inventory.is_closed &&
          availableRooms >= item.quantity;

        if (!bookable) {
          itemAvailable = false;
        }

        minAvailable = Math.min(minAvailable, availableRooms);

        return {
          date,
          has_inventory: inventory !== undefined,
          is_closed: inventory?.is_closed ?? false,
          available_rooms: availableRooms,
          price_per_night: inventory?.price_per_night ?? null,
          is_bookable: bookable,
        };
      });

      if (!itemAvailable) {
        isAvailable = false;
      }

      items.push({
        room_type_id: room.id,
        room_name: room.name,
        quantity: item.quantity,
        is_available: itemAvailable,
        available_rooms:
          minAvailable === Number.MAX_SAFE_INTEGER ? 0 : minAvailable,
        nights: nightBreakdown,
      });
    }

    return {
      hotel_id: hotel.id,
      check_in_date: dto.check_in_date,
      check_out_date: dto.check_out_date,
      nights: nights.length,
      currency: rooms[0].currency,
      is_available: isAvailable,
      items,
    };
  }

  // ---------------------------------------------------------------------------
  // Public read-only availability
  // ---------------------------------------------------------------------------

  async findPublicAvailability(
    hotelId: string,
    roomId: string,
    query: QueryPublicAvailabilityDto,
  ): Promise<PublicRoomAvailabilityResponseDto> {
    const dates = this.resolveInclusiveRange(query.start_date, query.end_date);

    const hotel = await this.hotelRepo.findOne({
      where: { id: hotelId, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
    }

    const room = await this.roomRepo.findOne({
      where: { id: roomId, hotel_id: hotelId, is_active: true },
    });

    if (!room) {
      throw new NotFoundException(this.i18n.t('errors.room.notFound'));
    }

    const inventories = await this.inventoryRepo.find({
      where: {
        room_type_id: room.id,
        date: Between(dates[0], dates[dates.length - 1]),
      },
      order: { date: 'ASC' },
    });

    const byDate = new Map(inventories.map((item) => [item.date, item]));

    // A date without a record is not bookable; no record is fabricated and
    // the room type base price is not used as a fallback.
    const items = dates.map((date) => {
      const inventory = byDate.get(date);

      if (!inventory) {
        return {
          date,
          has_inventory: false,
          is_closed: false,
          available_rooms: 0,
          bookable_rooms: 0,
          price_per_night: null,
        };
      }

      const availableRooms = Math.max(
        0,
        inventory.total_rooms - inventory.reserved_rooms,
      );

      return {
        date,
        has_inventory: true,
        is_closed: inventory.is_closed,
        available_rooms: availableRooms,
        bookable_rooms: inventory.is_closed ? 0 : availableRooms,
        price_per_night: inventory.price_per_night,
      };
    });

    return {
      room_type_id: room.id,
      currency: room.currency,
      start_date: dates[0],
      end_date: dates[dates.length - 1],
      items,
    };
  }

  // ---------------------------------------------------------------------------
  // Room reservation helpers.
  //
  // Used by the Booking module when handling reservations. The EntityManager
  // is passed in so inventory updates and booking creation stay in one
  // transaction.
  // ---------------------------------------------------------------------------

  private async withInventoryLock<T>(
    roomTypeId: string,
    date: string,
    manager: EntityManager | undefined,
    handler: (
      repo: Repository<RoomInventoryEntity>,
      inventory: RoomInventoryEntity,
    ) => Promise<T>,
  ): Promise<T> {
    const run = async (entityManager: EntityManager): Promise<T> => {
      const repo = entityManager.getRepository(RoomInventoryEntity);
      const inventory = await repo.findOne({
        where: { room_type_id: roomTypeId, date },
        lock: { mode: 'pessimistic_write' },
      });

      if (!inventory) {
        throw new NotFoundException(
          this.i18n.t('errors.roomInventory.notFound'),
        );
      }

      return handler(repo, inventory);
    };

    return manager ? run(manager) : this.inventoryRepo.manager.transaction(run);
  }

  async reserveRooms(
    roomTypeId: string,
    date: string,
    rooms: number,
    manager?: EntityManager,
  ): Promise<RoomInventoryEntity> {
    if (!Number.isInteger(rooms) || rooms <= 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidReservationQuantity'),
      );
    }

    this.assertDate(date);

    return this.withInventoryLock(
      roomTypeId,
      date,
      manager,
      async (repo, inventory) => {
        if (inventory.is_closed) {
          throw new BadRequestException(
            this.i18n.t('errors.roomInventory.closed'),
          );
        }

        if (inventory.reserved_rooms + rooms > inventory.total_rooms) {
          throw new BadRequestException(
            this.i18n.t('errors.roomInventory.reservedExceedsTotal'),
          );
        }

        inventory.reserved_rooms += rooms;

        return repo.save(inventory);
      },
    );
  }

  async releaseRooms(
    roomTypeId: string,
    date: string,
    rooms: number,
    manager?: EntityManager,
  ): Promise<RoomInventoryEntity> {
    if (!Number.isInteger(rooms) || rooms <= 0) {
      throw new BadRequestException(
        this.i18n.t('errors.roomInventory.invalidReservationQuantity'),
      );
    }

    this.assertDate(date);

    return this.withInventoryLock(
      roomTypeId,
      date,
      manager,
      async (repo, inventory) => {
        if (inventory.reserved_rooms < rooms) {
          throw new BadRequestException(
            this.i18n.t('errors.roomInventory.releaseExceedsReserved'),
          );
        }

        inventory.reserved_rooms -= rooms;

        return repo.save(inventory);
      },
    );
  }
}
