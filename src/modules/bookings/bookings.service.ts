import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nService } from '@nestjs/i18n';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { In, LessThanOrEqual, Repository } from 'typeorm';
import type { EntityManager, SelectQueryBuilder } from 'typeorm';

import { PaginationResult } from '../../common/base/interface/pagination-result.interface.js';
import { BookingStatus } from '../../common/enums/booking.enum.js';
import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import { PaymentStatus } from '../../common/enums/payment.enum.js';
import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import {
  compareCalendarDates,
  enumerateCalendarDates,
  hoursUntilInstant,
  isValidCalendarDate,
  parseTimeOfDay,
  todayInTimeZone,
  zonedDateTimeToInstant,
} from '../../common/utils/calendar-date.util.js';
import {
  addMoney,
  multiplyMoney,
  subtractMoney,
} from '../../common/utils/money.util.js';
import { BookingItemsService } from '../booking-items/booking-items.service.js';
import type { PreparedBookingItem } from '../booking-items/booking-item.types.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { CancellationPoliciesService } from '../cancellation-policies/cancellation-policies.service.js';
import { DEFAULT_HOTEL_CHECK_IN_TIME } from '../cancellation-policies/cancellation-policy.types.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundsService } from '../refunds/refunds.service.js';
import { RoomInventoriesService } from '../room-inventories/room-inventories.service.js';
import type { RoomInventoryEntity } from '../room-inventories/entities/room-inventory.entity.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import {
  BOOKING_EXPIRATION_BATCH_SIZE,
  DEFAULT_BOOKING_EXPIRATION_MINUTES,
  MAX_BOOKING_STAY_NIGHTS,
} from './booking.constants.js';
import {
  BookingQuoteResponseDto,
  QuoteItemDto,
  QuoteNightDto,
} from './dto/booking-quote-response.dto.js';
import { BookingResponseDto } from './dto/booking-response.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { QuoteBookingDto } from './dto/quote-booking.dto.js';
import { QueryAdminBookingDto } from './dto/query-admin-booking.dto.js';
import {
  BOOKING_SORT_FIELDS,
  QueryBookingDto,
} from './dto/query-booking.dto.js';
import { QueryPartnerBookingDto } from './dto/query-partner-booking.dto.js';
import { UpdateAdminBookingStatusDto } from './dto/update-admin-booking-status.dto.js';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity.js';
import { BookingEntity } from './entities/booking.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  [BookingStatus.PENDING]: [
    BookingStatus.CONFIRMED,
    BookingStatus.CANCELLED,
    BookingStatus.EXPIRED,
  ],
  [BookingStatus.CONFIRMED]: [BookingStatus.CANCELLED, BookingStatus.COMPLETED],
  [BookingStatus.CANCELLED]: [],
  [BookingStatus.EXPIRED]: [],
  [BookingStatus.COMPLETED]: [],
};

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    @InjectRepository(BookingStatusHistoryEntity)
    private readonly historyRepo: Repository<BookingStatusHistoryEntity>,

    @InjectRepository(HotelEntity)
    private readonly hotelRepo: Repository<HotelEntity>,

    @InjectRepository(RoomEntity)
    private readonly roomRepo: Repository<RoomEntity>,

    private readonly inventoryService: RoomInventoriesService,
    private readonly bookingItemsService: BookingItemsService,
    private readonly config: ConfigService,
    private readonly i18n: I18nService,

    // Optional so existing unit tests keep the original constructor. Nest
    // always injects these repositories at runtime.
    @Optional()
    @InjectRepository(PartnerEntity)
    private readonly partnerRepo?: Repository<PartnerEntity>,

    // Optional only for the legacy unit-test constructor. Nest injects every
    // dependency below at runtime.
    @Optional()
    @InjectRepository(BookingItemEntity)
    private readonly bookingItemRepo?: Repository<BookingItemEntity>,

    @Optional()
    private readonly cancellationPoliciesService?: CancellationPoliciesService,

    @Optional()
    private readonly refundsService?: RefundsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Authorization
  // ---------------------------------------------------------------------------

  private hasRole(requester: Requester, role: RoleEnum): boolean {
    return requester.roles?.includes(role) ?? false;
  }

  private isAdmin(requester: Requester): boolean {
    return this.hasRole(requester, RoleEnum.ADMIN);
  }

  private assertCustomerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.CUSTOMER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.booking.createRequiresCustomer'),
      );
    }
  }

  private assertAdminRole(requester: Requester): void {
    if (!this.isAdmin(requester)) {
      throw new ForbiddenException(
        this.i18n.t('errors.booking.adminRequiresAdmin'),
      );
    }
  }

  private assertBookingAccess(
    booking: BookingEntity,
    requester: Requester,
  ): void {
    if (this.isAdmin(requester)) {
      return;
    }

    if (booking.customer_id !== requester.sub) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }
  }

  private assertPartnerRole(requester: Requester): void {
    if (!this.hasRole(requester, RoleEnum.PARTNER)) {
      throw new ForbiddenException(
        this.i18n.t('errors.booking.partnerRequiresPartner'),
      );
    }
  }

  // Resolves the partner profile from the verified JWT and returns the hotels
  // it owns. Ownership is never taken from a request parameter.
  private async resolvePartnerHotelIds(userId: string): Promise<string[]> {
    if (!this.partnerRepo) {
      return [];
    }

    const partner = await this.partnerRepo.findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      return [];
    }

    const hotels = await this.hotelRepo.find({
      where: { partner_id: partner.id },
      select: { id: true },
    });

    return hotels.map((hotel) => hotel.id);
  }

  // A booking belongs to a partner when at least one of its items is a room
  // type of a hotel owned by that partner.
  private async partnerOwnsBooking(
    manager: EntityManager,
    bookingId: string,
    userId: string,
  ): Promise<boolean> {
    const partner = await manager.getRepository(PartnerEntity).findOne({
      where: { user_id: userId },
      select: { id: true },
    });

    if (!partner) {
      return false;
    }

    return manager
      .getRepository(BookingItemEntity)
      .createQueryBuilder('item')
      .innerJoin('item.room_type', 'room')
      .innerJoin('room.hotel', 'hotel')
      .where('item.booking_id = :bookingId', { bookingId })
      .andWhere('hotel.partner_id = :partnerId', {
        partnerId: partner.id,
      })
      .getExists();
  }

  // Refunds are out of scope, so a booking whose payment already succeeded can
  // never be cancelled: doing so would keep the money with no reversal path.
  private async assertNoSuccessfulPayment(
    manager: EntityManager,
    bookingId: string,
  ): Promise<void> {
    const success = await manager.getRepository(PaymentEntity).findOne({
      where: { booking_id: bookingId, status: PaymentStatus.SUCCESS },
      select: { id: true, status: true },
    });

    // The status guard keeps this defensive even if a query mock returns an
    // unrelated row.
    if (success?.status === PaymentStatus.SUCCESS) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.cancelPaidNotAllowed'),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Date and money helpers
  // ---------------------------------------------------------------------------

  private timeZone(): string {
    return this.config.get<string>('TZ') ?? 'Asia/Ho_Chi_Minh';
  }

  private today(): string {
    return todayInTimeZone(this.timeZone());
  }

  // Cancellation eligibility is measured against the hotel's check-in time on
  // the booking's own check-in date, in the business timezone. The policy
  // snapshot is never used to infer a date.
  private async resolveCheckInInstant(
    booking: Pick<BookingEntity, 'id' | 'check_in_date'>,
  ): Promise<Date> {
    let checkInTime = DEFAULT_HOTEL_CHECK_IN_TIME;

    if (this.bookingItemRepo) {
      const item = await this.bookingItemRepo
        .createQueryBuilder('item')
        .innerJoinAndSelect('item.room_type', 'room')
        .innerJoinAndSelect('room.hotel', 'hotel')
        .where('item.booking_id = :bookingId', { bookingId: booking.id })
        .orderBy('item.created_at', 'ASC')
        .getOne();
      const hotelTime = item?.room_type?.hotel?.check_in_time;

      if (hotelTime && parseTimeOfDay(hotelTime)) {
        checkInTime = hotelTime;
      }
    }

    return zonedDateTimeToInstant(
      booking.check_in_date,
      checkInTime,
      this.timeZone(),
    );
  }

  private async hoursBeforeCheckIn(
    booking: Pick<BookingEntity, 'id' | 'check_in_date'>,
  ): Promise<number> {
    return hoursUntilInstant(await this.resolveCheckInInstant(booking));
  }

  private getExpirationMinutes(): number {
    const raw = this.config.get<string>('BOOKING_EXPIRATION_MINUTES');
    const parsed = raw === undefined ? Number.NaN : Number(raw);

    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_BOOKING_EXPIRATION_MINUTES;
  }

  // Check-out is exclusive: the returned list contains occupied nights only.
  private getStayDates(checkIn: string, checkOut: string): string[] {
    if (!isValidCalendarDate(checkIn) || !isValidCalendarDate(checkOut)) {
      throw new BadRequestException(this.i18n.t('errors.booking.invalidDate'));
    }

    if (compareCalendarDates(checkIn, checkOut) >= 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidDateRange'),
      );
    }

    const allDates = enumerateCalendarDates(
      checkIn,
      checkOut,
      MAX_BOOKING_STAY_NIGHTS + 2,
    );

    if (allDates.length > MAX_BOOKING_STAY_NIGHTS + 1) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.stayTooLong', {
          args: { max: MAX_BOOKING_STAY_NIGHTS },
        }),
      );
    }

    const stayDates = allDates.slice(0, -1);

    if (stayDates.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidDateRange'),
      );
    }

    return stayDates;
  }

  private generateBookingCode(): string {
    return `BK-${randomBytes(8).toString('hex').toUpperCase()}`;
  }

  private async createUniqueBookingCode(
    manager: EntityManager,
  ): Promise<string> {
    const repo = manager.getRepository(BookingEntity);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = this.generateBookingCode();
      const existing = await repo.findOne({
        where: { booking_code: code },
        withDeleted: true,
        select: { id: true },
      });

      if (!existing) {
        return code;
      }
    }

    throw new ConflictException(
      this.i18n.t('errors.booking.bookingCodeConflict'),
    );
  }

  // ---------------------------------------------------------------------------
  // Inventory reservation
  // ---------------------------------------------------------------------------

  // Missing, closed and exhausted inventory all mean the same thing to a
  // customer: the requested night cannot be booked. The original inventory
  // error is replaced with a booking-level message that includes the date.
  private async reserveNight(
    manager: EntityManager,
    room: RoomEntity,
    date: string,
    quantity: number,
  ): Promise<RoomInventoryEntity> {
    try {
      return await this.inventoryService.reserveRooms(
        room.id,
        date,
        quantity,
        manager,
      );
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.inventoryUnavailable', {
            args: { room: room.name, date },
          }),
        );
      }

      throw error;
    }
  }

  // Release is driven only by persisted BookingItemNight rows, never by
  // client input. Rows are grouped and sorted by (room_type_id, date) to keep
  // lock ordering deterministic.
  private async releaseBookingInventory(
    manager: EntityManager,
    bookingId: string,
  ): Promise<void> {
    const items = await this.bookingItemsService.findItemsWithNights(
      manager,
      bookingId,
    );

    const totals = new Map<
      string,
      { roomTypeId: string; date: string; quantity: number }
    >();

    for (const item of items) {
      for (const night of item.nights ?? []) {
        const key = `${item.room_type_id}|${night.stay_date}`;
        const current = totals.get(key);

        if (current) {
          current.quantity += night.quantity;
        } else {
          totals.set(key, {
            roomTypeId: item.room_type_id,
            date: night.stay_date,
            quantity: night.quantity,
          });
        }
      }
    }

    const entries = [...totals.values()].sort((left, right) => {
      if (left.roomTypeId !== right.roomTypeId) {
        return left.roomTypeId < right.roomTypeId ? -1 : 1;
      }

      return compareCalendarDates(left.date, right.date);
    });

    for (const entry of entries) {
      await this.inventoryService.releaseRooms(
        entry.roomTypeId,
        entry.date,
        entry.quantity,
        manager,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Booking creation
  // ---------------------------------------------------------------------------

  async create(
    dto: CreateBookingDto,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    this.assertCustomerRole(requester);

    if (dto.items.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.itemsRequired'),
      );
    }

    const uniqueRoomIds = [
      ...new Set(dto.items.map((item) => item.room_type_id)),
    ];

    if (uniqueRoomIds.length !== dto.items.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.duplicateRoomType'),
      );
    }

    const stayDates = this.getStayDates(dto.check_in_date, dto.check_out_date);

    if (compareCalendarDates(dto.check_in_date, this.today()) < 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.checkInInPast'),
      );
    }

    const hotel = await this.hotelRepo.findOne({
      where: { id: dto.hotel_id, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.hotelNotEligible'),
      );
    }

    const rooms = await this.roomRepo.find({
      where: {
        id: In(uniqueRoomIds),
        hotel_id: dto.hotel_id,
        is_active: true,
      },
    });

    if (rooms.length !== uniqueRoomIds.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.roomNotEligible'),
      );
    }

    const roomById = new Map(rooms.map((room) => [room.id, room]));
    const currency = rooms[0].currency.toUpperCase();

    if (rooms.some((room) => room.currency.toUpperCase() !== currency)) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.currencyMismatch'),
      );
    }

    const bookingChildren = dto.children ?? 0;
    let adultsTotal = 0;
    let childrenTotal = 0;

    for (const item of dto.items) {
      const room = roomById.get(item.room_type_id);
      const itemChildren = item.children ?? 0;

      if (!room) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.roomNotEligible'),
        );
      }

      const maxAdults = room.max_adults * item.quantity;
      const maxChildren = room.max_children * item.quantity;

      if (item.adults > maxAdults || itemChildren > maxChildren) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.occupancyExceeded', {
            args: {
              room: room.name,
              maxAdults,
              maxChildren,
            },
          }),
        );
      }

      adultsTotal += item.adults;
      childrenTotal += itemChildren;
    }

    if (adultsTotal !== dto.adults || childrenTotal !== bookingChildren) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.guestCountMismatch'),
      );
    }

    const expiresAt = new Date(
      Date.now() + this.getExpirationMinutes() * 60_000,
    );

    const bookingId = await this.bookingRepo.manager.transaction(
      async (manager) => {
        // The active policy is read and copied in the same transaction as the
        // booking. A later policy change can never alter this booking.
        const policySnapshot = this.cancellationPoliciesService
          ? await this.cancellationPoliciesService.getActivePolicySnapshot(
              manager,
            )
          : null;

        if (this.cancellationPoliciesService && !policySnapshot) {
          throw new BadRequestException(
            this.i18n.t('errors.cancellationPolicy.noActivePolicy'),
          );
        }

        const prepared: PreparedBookingItem[] = [];

        // Deterministic order keeps concurrent transactions from locking the
        // same inventory rows in different sequences.
        const sortedItems = [...dto.items].sort((left, right) =>
          left.room_type_id.localeCompare(right.room_type_id),
        );

        try {
          for (const item of sortedItems) {
            const room = roomById.get(item.room_type_id);

            if (!room) {
              throw new BadRequestException(
                this.i18n.t('errors.booking.roomNotEligible'),
              );
            }

            const nights = [];

            for (const date of stayDates) {
              const inventory = await this.reserveNight(
                manager,
                room,
                date,
                item.quantity,
              );

              nights.push({
                stay_date: date,
                unit_price: inventory.price_per_night,
                quantity: item.quantity,
                subtotal: multiplyMoney(
                  inventory.price_per_night,
                  item.quantity,
                ),
              });
            }

            prepared.push({
              room,
              quantity: item.quantity,
              adults: item.adults,
              children: item.children ?? 0,
              // Reference price only. The item total is the sum of nightly
              // snapshots because prices can differ per date.
              unit_price_snapshot: nights[0].unit_price,
              subtotal: addMoney(nights.map((night) => night.subtotal)),
              nights,
            });
          }

          const subtotal = addMoney(prepared.map((item) => item.subtotal));
          const discount = '0.00';
          const total = subtractMoney(subtotal, discount);
          const repo = manager.getRepository(BookingEntity);
          const booking = repo.create({
            booking_code: await this.createUniqueBookingCode(manager),
            customer_id: requester.sub,
            status: BookingStatus.PENDING,
            check_in_date: dto.check_in_date,
            check_out_date: dto.check_out_date,
            adults: dto.adults,
            children: bookingChildren,
            guest_name: dto.guest_name,
            guest_email: dto.guest_email,
            guest_phone: dto.guest_phone,
            special_requests: dto.special_requests ?? null,
            subtotal,
            discount_amount: discount,
            total_amount: total,
            currency,
            expires_at: expiresAt,
            confirmed_at: null,
            cancelled_at: null,
            cancellation_policy_id: policySnapshot?.policyId ?? null,
            cancellation_policy_snapshot: policySnapshot,
            cancellation_reason: null,
            cancellation_fee: '0.00',
            refundable_amount: '0.00',
          });

          await repo.save(booking);
          await this.bookingItemsService.createMany(manager, booking, prepared);
          await this.recordInitialHistory(manager, booking, requester.sub);

          return booking.id;
        } catch (error) {
          if (error instanceof RangeError) {
            throw new BadRequestException(
              this.i18n.t('errors.booking.totalTooLarge'),
            );
          }

          throw error;
        }
      },
    );

    return this.loadBookingForRequester(bookingId, requester);
  }

  // ---------------------------------------------------------------------------
  // Price quote
  // ---------------------------------------------------------------------------

  // Read-only price/availability preview. It uses the same date convention and
  // money helpers as booking creation but never locks or reserves inventory;
  // create() always revalidates everything inside its transaction.
  async quote(dto: QuoteBookingDto): Promise<BookingQuoteResponseDto> {
    if (dto.items.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.itemsRequired'),
      );
    }

    const stayDates = this.getStayDates(dto.check_in_date, dto.check_out_date);

    if (compareCalendarDates(dto.check_in_date, this.today()) < 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.checkInInPast'),
      );
    }

    const uniqueRoomIds = [
      ...new Set(dto.items.map((item) => item.room_type_id)),
    ];

    if (uniqueRoomIds.length !== dto.items.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.duplicateRoomType'),
      );
    }

    const hotel = await this.hotelRepo.findOne({
      where: { id: dto.hotel_id, status: HotelStatus.APPROVED },
      select: { id: true },
    });

    if (!hotel) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.hotelNotEligible'),
      );
    }

    const rooms = await this.roomRepo.find({
      where: {
        id: In(uniqueRoomIds),
        hotel_id: dto.hotel_id,
        is_active: true,
      },
    });

    if (rooms.length !== uniqueRoomIds.length) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.roomNotEligible'),
      );
    }

    const roomById = new Map(rooms.map((room) => [room.id, room]));
    const currency = rooms[0].currency.toUpperCase();

    if (rooms.some((room) => room.currency.toUpperCase() !== currency)) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.currencyMismatch'),
      );
    }

    const bookingChildren = dto.children ?? 0;
    let adultsTotal = 0;
    let childrenTotal = 0;

    for (const item of dto.items) {
      const room = roomById.get(item.room_type_id);
      const itemChildren = item.children ?? 0;

      if (!room) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.roomNotEligible'),
        );
      }

      const maxAdults = room.max_adults * item.quantity;
      const maxChildren = room.max_children * item.quantity;

      if (item.adults > maxAdults || itemChildren > maxChildren) {
        throw new BadRequestException(
          this.i18n.t('errors.booking.occupancyExceeded', {
            args: { room: room.name, maxAdults, maxChildren },
          }),
        );
      }

      adultsTotal += item.adults;
      childrenTotal += itemChildren;
    }

    if (adultsTotal !== dto.adults || childrenTotal !== bookingChildren) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.guestCountMismatch'),
      );
    }

    const items: QuoteItemDto[] = [];
    let isAvailable = true;

    for (const item of dto.items) {
      const room = roomById.get(item.room_type_id)!;
      const inventories = await this.inventoryService.findForDates(
        room.id,
        stayDates,
      );
      const byDate = new Map(
        inventories.map((inventory) => [inventory.date, inventory]),
      );

      let itemAvailable = true;
      const nights: QuoteNightDto[] = stayDates.map((date) => {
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

        return {
          stay_date: date,
          unit_price: inventory?.price_per_night ?? null,
          subtotal: inventory
            ? multiplyMoney(inventory.price_per_night, item.quantity)
            : null,
          has_inventory: inventory !== undefined,
          is_closed: inventory?.is_closed ?? false,
          available_rooms: availableRooms,
        };
      });

      if (!itemAvailable) {
        isAvailable = false;
      }

      items.push({
        room_type_id: room.id,
        room_name: room.name,
        quantity: item.quantity,
        adults: item.adults,
        children: item.children ?? 0,
        is_available: itemAvailable,
        nights,
        subtotal: addMoney(nights.map((night) => night.subtotal ?? '0.00')),
      });
    }

    const subtotal = addMoney(items.map((item) => item.subtotal));
    const discount = '0.00';

    return {
      hotel_id: dto.hotel_id,
      check_in_date: dto.check_in_date,
      check_out_date: dto.check_out_date,
      nights: stayDates.length,
      currency,
      is_available: isAvailable,
      items,
      subtotal,
      discount_amount: discount,
      total_amount: subtractMoney(subtotal, discount),
    };
  }

  private async recordInitialHistory(
    manager: EntityManager,
    booking: BookingEntity,
    changedBy: string,
  ): Promise<void> {
    const repo = manager.getRepository(BookingStatusHistoryEntity);

    await repo.save(
      repo.create({
        booking_id: booking.id,
        old_status: null,
        new_status: BookingStatus.PENDING,
        changed_by: changedBy,
        note: 'Booking created',
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Status transitions
  // ---------------------------------------------------------------------------

  // Public so PaymentsService can confirm a booking inside its own transaction
  // without duplicating status-history logic.
  async applyStatusTransition(
    manager: EntityManager,
    booking: BookingEntity,
    newStatus: BookingStatus,
    changedBy: string | null,
    note: string,
  ): Promise<BookingEntity> {
    if (booking.status === newStatus) {
      return booking;
    }

    if (!ALLOWED_TRANSITIONS[booking.status].includes(newStatus)) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidStatusTransition', {
          args: { status: booking.status },
        }),
      );
    }

    const oldStatus = booking.status;
    booking.status = newStatus;

    if (newStatus === BookingStatus.CONFIRMED) {
      booking.confirmed_at = new Date();
    }

    if (newStatus === BookingStatus.CANCELLED) {
      booking.cancelled_at = new Date();
    }

    if (newStatus === BookingStatus.COMPLETED) {
      booking.completed_at = new Date();
    }

    const bookingRepo = manager.getRepository(BookingEntity);
    const saved = await bookingRepo.save(booking);
    const historyRepo = manager.getRepository(BookingStatusHistoryEntity);

    await historyRepo.save(
      historyRepo.create({
        booking_id: booking.id,
        old_status: oldStatus,
        new_status: newStatus,
        changed_by: changedBy,
        note,
      }),
    );

    return saved;
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  private async loadBookingDetail(id: string): Promise<{
    booking: BookingEntity;
    history: BookingStatusHistoryEntity[];
  }> {
    const booking = await this.bookingRepo.findOne({
      where: { id },
      relations: {
        items: {
          nights: true,
          room_type: { hotel: { partner: true } },
        },
        payments: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }

    const history = await this.historyRepo.find({
      where: { booking_id: id },
      order: { created_at: 'ASC' },
    });

    return { booking, history };
  }

  private async loadBookingForRequester(
    id: string,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    const { booking, history } = await this.loadBookingDetail(id);
    this.assertBookingAccess(booking, requester);

    return BookingResponseDto.fromEntity(booking, {
      payments: booking.payments ?? [],
      statusHistory: history,
    });
  }

  async findOne(id: string, requester: Requester): Promise<BookingResponseDto> {
    return this.loadBookingForRequester(id, requester);
  }

  private applyBookingFilters(
    qb: SelectQueryBuilder<BookingEntity>,
    query: QueryBookingDto,
  ): void {
    if (query.status) {
      qb.andWhere('booking.status = :status', { status: query.status });
    }

    if (query.payment_status) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM payments payment_filter ' +
          'WHERE payment_filter.booking_id = booking.id ' +
          'AND payment_filter.status = :payment_status ' +
          'AND payment_filter.deleted_at IS NULL)',
        { payment_status: query.payment_status },
      );
    }

    if (query.booking_code) {
      qb.andWhere('booking.booking_code ILIKE :booking_code', {
        booking_code: `%${query.booking_code}%`,
      });
    }

    if (query.check_in_from) {
      qb.andWhere('booking.check_in_date >= :check_in_from', {
        check_in_from: query.check_in_from,
      });
    }

    if (query.check_in_to) {
      qb.andWhere('booking.check_in_date <= :check_in_to', {
        check_in_to: query.check_in_to,
      });
    }
  }

  private applyBookingSort(
    qb: SelectQueryBuilder<BookingEntity>,
    query: QueryBookingDto,
  ): void {
    const sortBy = query.sort_by ?? 'created_at';

    if (!BOOKING_SORT_FIELDS.includes(sortBy)) {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortField'),
      );
    }

    const sortOrder = (query.sort_order ?? 'DESC').toUpperCase();

    if (sortOrder !== 'ASC' && sortOrder !== 'DESC') {
      throw new BadRequestException(
        this.i18n.t('errors.common.invalidSortOrder'),
      );
    }

    qb.orderBy(`booking.${sortBy}`, sortOrder);
  }

  private async paginate(
    qb: SelectQueryBuilder<BookingEntity>,
    query: QueryBookingDto,
    includePayments = false,
  ): Promise<PaginationResult<BookingResponseDto>> {
    const toDto = (booking: BookingEntity): BookingResponseDto =>
      BookingResponseDto.fromEntity(
        booking,
        includePayments ? { payments: booking.payments ?? [] } : {},
      );
    const page = Number(query.page);
    const limit = Number(query.limit);

    if (!Number.isInteger(page) || page < 1) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidPagination'),
      );
    }

    if (limit === -1) {
      const items = await qb.getMany();

      return {
        items: items.map((booking) => toDto(booking)),
        meta: {
          page: 1,
          limit,
          total: items.length,
          total_pages: 1,
        },
      };
    }

    if (!Number.isInteger(limit) || limit < 1) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.invalidPagination'),
      );
    }

    qb.skip((page - 1) * limit).take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items: items.map((booking) => toDto(booking)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async findMyBookings(
    query: QueryBookingDto,
    requester: Requester,
  ): Promise<PaginationResult<BookingResponseDto>> {
    this.assertCustomerRole(requester);

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.items', 'item')
      .leftJoinAndSelect('item.nights', 'night')
      .where('booking.customer_id = :customerId', {
        customerId: requester.sub,
      })
      .distinct(true);

    this.applyBookingFilters(qb, query);
    this.applyBookingSort(qb, query);

    return this.paginate(qb, query);
  }

  async adminFindAll(
    query: QueryAdminBookingDto,
    requester: Requester,
  ): Promise<PaginationResult<BookingResponseDto>> {
    this.assertAdminRole(requester);

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.items', 'item')
      .leftJoinAndSelect('item.nights', 'night')
      .distinct(true);

    if (query.customer_id) {
      qb.andWhere('booking.customer_id = :customer_id', {
        customer_id: query.customer_id,
      });
    }

    if (query.hotel_id) {
      qb.innerJoin('item.room_type', 'filteredRoom').andWhere(
        'filteredRoom.hotel_id = :hotel_id',
        { hotel_id: query.hotel_id },
      );
    }

    if (query.partner_id) {
      qb.innerJoin('item.room_type', 'partnerRoom')
        .innerJoin('partnerRoom.hotel', 'partnerHotel')
        .andWhere('partnerHotel.partner_id = :partner_id', {
          partner_id: query.partner_id,
        });
    }

    if (query.check_out_from) {
      qb.andWhere('booking.check_out_date >= :check_out_from', {
        check_out_from: query.check_out_from,
      });
    }

    if (query.check_out_to) {
      qb.andWhere('booking.check_out_date <= :check_out_to', {
        check_out_to: query.check_out_to,
      });
    }

    if (query.created_from) {
      qb.andWhere('booking.created_at >= :created_from', {
        created_from: `${query.created_from}T00:00:00Z`,
      });
    }

    if (query.created_to) {
      qb.andWhere('booking.created_at <= :created_to', {
        created_to: `${query.created_to}T23:59:59.999Z`,
      });
    }

    this.applyBookingFilters(qb, query);
    this.applyBookingSort(qb, query);

    return this.paginate(qb, query);
  }

  async adminFindOne(
    id: string,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    this.assertAdminRole(requester);
    return this.loadBookingForRequester(id, requester);
  }

  // ---------------------------------------------------------------------------
  // Cancellation and expiration
  // ---------------------------------------------------------------------------

  // Creates the refund rows and writes the cancellation audit fields on the
  // booking. It must run inside the caller's transaction, after the booking
  // row lock and before the status transition is saved.
  private async recordCancellation(
    manager: EntityManager,
    booking: BookingEntity,
    reason: string,
    hoursBeforeCheckIn: number,
  ): Promise<string[]> {
    if (!this.refundsService) {
      // Compatibility path for the original unit-test constructor: without
      // the refunds module a paid booking still cannot be cancelled.
      await this.assertNoSuccessfulPayment(manager, booking.id);
      booking.cancellation_reason = reason;
      booking.cancellation_fee = '0.00';
      booking.refundable_amount = '0.00';

      return [];
    }

    const result = await this.refundsService.createCancellationRefunds(
      manager,
      booking,
      reason,
      hoursBeforeCheckIn,
    );

    booking.cancellation_reason = reason;
    booking.cancellation_fee = result.cancellationFee;
    booking.refundable_amount = result.refundableAmount;

    return result.refundIds;
  }

  private async processCancellationRefunds(refundIds: string[]): Promise<void> {
    if (refundIds.length === 0 || !this.refundsService) {
      return;
    }

    await this.refundsService.processRefunds(refundIds);
  }

  async cancel(id: string, requester: Requester): Promise<BookingResponseDto> {
    this.assertCustomerRole(requester);

    const result = await this.bookingRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(BookingEntity);
        const booking = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!booking || booking.customer_id !== requester.sub) {
          throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
        }

        if (
          booking.status !== BookingStatus.PENDING &&
          booking.status !== BookingStatus.CONFIRMED
        ) {
          throw new BadRequestException(
            this.i18n.t('errors.booking.cancelNotAllowed', {
              args: { status: booking.status },
            }),
          );
        }

        const hours = await this.hoursBeforeCheckIn(booking);

        if (hours < 0) {
          throw new BadRequestException(
            this.i18n.t('errors.booking.cancelAfterCheckIn'),
          );
        }

        const reason = 'Booking cancelled by customer';
        const refundIds = await this.recordCancellation(
          manager,
          booking,
          reason,
          hours,
        );

        // Release first: if it fails, the status change and refunds are rolled
        // back too.
        await this.releaseBookingInventory(manager, booking.id);
        await this.applyStatusTransition(
          manager,
          booking,
          BookingStatus.CANCELLED,
          requester.sub,
          reason,
        );

        return { bookingId: booking.id, refundIds };
      },
    );

    await this.processCancellationRefunds(result.refundIds);

    return this.loadBookingForRequester(result.bookingId, requester);
  }

  async expireBookingById(id: string): Promise<boolean> {
    return this.bookingRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(BookingEntity);
      const booking = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking || booking.status !== BookingStatus.PENDING) {
        return false;
      }

      const now = new Date();

      if (!booking.expires_at || booking.expires_at.getTime() > now.getTime()) {
        return false;
      }

      await this.releaseBookingInventory(manager, booking.id);
      await this.applyStatusTransition(
        manager,
        booking,
        BookingStatus.EXPIRED,
        null,
        'Booking expired',
      );

      return true;
    });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async expirePendingBookings(): Promise<void> {
    if (this.config.get<string>('ENABLE_CRON') !== 'true') {
      return;
    }

    const now = new Date();
    const candidates = await this.bookingRepo.find({
      where: {
        status: BookingStatus.PENDING,
        expires_at: LessThanOrEqual(now),
      },
      select: { id: true },
      order: { expires_at: 'ASC' },
      take: BOOKING_EXPIRATION_BATCH_SIZE,
    });

    for (const candidate of candidates) {
      try {
        await this.expireBookingById(candidate.id);
      } catch (error) {
        this.logger.error(
          `Failed to expire booking ${candidate.id}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Automatic completion after check-out
  // ---------------------------------------------------------------------------

  async completeBookingById(id: string): Promise<boolean> {
    return this.bookingRepo.manager.transaction(async (manager) => {
      const repo = manager.getRepository(BookingEntity);
      const booking = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking || booking.status !== BookingStatus.CONFIRMED) {
        return false;
      }

      // Check-out is the first date the stay no longer occupies inventory; a
      // booking is complete once that date is reached or passed.
      if (compareCalendarDates(booking.check_out_date, this.today()) > 0) {
        return false;
      }

      await this.applyStatusTransition(
        manager,
        booking,
        BookingStatus.COMPLETED,
        null,
        'Booking completed after check-out',
      );

      return true;
    });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async completePastBookings(): Promise<void> {
    if (this.config.get<string>('ENABLE_CRON') !== 'true') {
      return;
    }

    const candidates = await this.bookingRepo.find({
      where: {
        status: BookingStatus.CONFIRMED,
        check_out_date: LessThanOrEqual(this.today()),
      },
      select: { id: true },
      order: { check_out_date: 'ASC' },
      take: BOOKING_EXPIRATION_BATCH_SIZE,
    });

    for (const candidate of candidates) {
      try {
        await this.completeBookingById(candidate.id);
      } catch (error) {
        this.logger.error(
          `Failed to complete booking ${candidate.id}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Partner booking management
  // ---------------------------------------------------------------------------

  async partnerFindAll(
    query: QueryPartnerBookingDto,
    requester: Requester,
  ): Promise<PaginationResult<BookingResponseDto>> {
    this.assertPartnerRole(requester);

    const hotelIds = await this.resolvePartnerHotelIds(requester.sub);

    const qb = this.bookingRepo
      .createQueryBuilder('booking')
      .leftJoinAndSelect('booking.items', 'item')
      .leftJoinAndSelect('item.nights', 'night')
      .leftJoinAndSelect('item.room_type', 'room')
      .leftJoinAndSelect('room.hotel', 'hotel')
      .leftJoinAndSelect('hotel.partner', 'partner')
      .leftJoinAndSelect('booking.payments', 'payment')
      .distinct(true);

    if (hotelIds.length === 0) {
      qb.andWhere('1 = 0');
    } else {
      qb.where(
        'EXISTS (SELECT 1 FROM booking_items partner_item ' +
          'INNER JOIN room_types partner_room ON partner_room.id = partner_item.room_type_id ' +
          'WHERE partner_item.booking_id = booking.id ' +
          'AND partner_room.hotel_id IN (:...hotelIds))',
        { hotelIds },
      );
    }

    if (query.hotel_id) {
      if (!hotelIds.includes(query.hotel_id)) {
        throw new NotFoundException(this.i18n.t('errors.hotel.notFound'));
      }

      qb.andWhere(
        'EXISTS (SELECT 1 FROM booking_items filtered_item ' +
          'INNER JOIN room_types filtered_room ON filtered_room.id = filtered_item.room_type_id ' +
          'WHERE filtered_item.booking_id = booking.id ' +
          'AND filtered_room.hotel_id = :filter_hotel_id)',
        { filter_hotel_id: query.hotel_id },
      );
    }

    this.applyBookingFilters(qb, query);
    this.applyBookingSort(qb, query);

    return this.paginate(qb, query, true);
  }

  async partnerFindOne(
    id: string,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    this.assertPartnerRole(requester);

    const { booking, history } = await this.loadBookingDetail(id);
    const owns = await this.partnerOwnsBooking(
      this.bookingRepo.manager,
      booking.id,
      requester.sub,
    );

    if (!owns) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }

    return BookingResponseDto.fromEntity(booking, {
      payments: booking.payments ?? [],
      statusHistory: history,
    });
  }

  async partnerCancel(
    id: string,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    this.assertPartnerRole(requester);

    const result = await this.bookingRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(BookingEntity);
        const booking = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (
          !booking ||
          !(await this.partnerOwnsBooking(manager, id, requester.sub))
        ) {
          throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
        }

        if (
          booking.status !== BookingStatus.PENDING &&
          booking.status !== BookingStatus.CONFIRMED
        ) {
          throw new BadRequestException(
            this.i18n.t('errors.booking.cancelNotAllowed', {
              args: { status: booking.status },
            }),
          );
        }

        const hours = await this.hoursBeforeCheckIn(booking);

        if (hours < 0) {
          throw new BadRequestException(
            this.i18n.t('errors.booking.cancelAfterCheckIn'),
          );
        }

        const reason = 'Booking cancelled by partner';
        const refundIds = await this.recordCancellation(
          manager,
          booking,
          reason,
          hours,
        );

        await this.releaseBookingInventory(manager, booking.id);
        await this.applyStatusTransition(
          manager,
          booking,
          BookingStatus.CANCELLED,
          requester.sub,
          reason,
        );

        return { bookingId: booking.id, refundIds };
      },
    );

    await this.processCancellationRefunds(result.refundIds);

    return this.partnerFindOne(result.bookingId, requester);
  }

  // ---------------------------------------------------------------------------
  // Admin booking management
  // ---------------------------------------------------------------------------

  async adminChangeStatus(
    id: string,
    dto: UpdateAdminBookingStatusDto,
    requester: Requester,
  ): Promise<BookingResponseDto> {
    this.assertAdminRole(requester);

    const reason = dto.reason.trim();

    if (reason.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.booking.statusReasonRequired'),
      );
    }

    const result = await this.bookingRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(BookingEntity);
        const booking = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!booking) {
          throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
        }

        let refundIds: string[] = [];

        if (dto.status === BookingStatus.COMPLETED) {
          if (booking.status !== BookingStatus.CONFIRMED) {
            throw new BadRequestException(
              this.i18n.t('errors.booking.invalidStatusTransition', {
                args: { status: booking.status },
              }),
            );
          }
        } else {
          if (
            booking.status !== BookingStatus.PENDING &&
            booking.status !== BookingStatus.CONFIRMED
          ) {
            throw new BadRequestException(
              this.i18n.t('errors.booking.cancelNotAllowed', {
                args: { status: booking.status },
              }),
            );
          }

          // Administrators may cancel after the hotel check-in time as an
          // operational override; the policy's 0-hour rule then applies.
          const hours = Math.max(0, await this.hoursBeforeCheckIn(booking));

          refundIds = await this.recordCancellation(
            manager,
            booking,
            reason,
            hours,
          );
          await this.releaseBookingInventory(manager, booking.id);
        }

        await this.applyStatusTransition(
          manager,
          booking,
          dto.status,
          requester.sub,
          reason,
        );

        return { bookingId: booking.id, refundIds };
      },
    );

    await this.processCancellationRefunds(result.refundIds);

    return this.loadBookingForRequester(result.bookingId, requester);
  }
}
