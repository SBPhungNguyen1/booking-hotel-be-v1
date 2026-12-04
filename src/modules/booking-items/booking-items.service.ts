import { Injectable, NotFoundException } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { BookingItemResponseDto } from './dto/booking-item-response.dto.js';
import { BookingItemEntity } from './entities/booking-item.entity.js';
import { BookingItemNightsService } from '../booking-item-nights/booking-item-nights.service.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { PreparedBookingItem } from './booking-item.types.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

@Injectable()
export class BookingItemsService {
  constructor(
    @InjectRepository(BookingItemEntity)
    private readonly itemRepo: Repository<BookingItemEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    private readonly nightsService: BookingItemNightsService,

    private readonly i18n: I18nService,
  ) {}

  private isAdmin(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.ADMIN) ?? false;
  }

  // Another customer's booking is reported as missing so ids cannot be
  // enumerated. Admins may read any booking.
  private async assertBookingReadable(
    bookingId: string,
    requester: Requester,
  ): Promise<void> {
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId },
      select: { id: true, customer_id: true },
    });

    if (
      !booking ||
      (!this.isAdmin(requester) && booking.customer_id !== requester.sub)
    ) {
      throw new NotFoundException(this.i18n.t('errors.booking.notFound'));
    }
  }

  // Called only by BookingsService inside its transaction. This service does
  // not decide prices or availability; it persists the prepared snapshots.
  async createMany(
    manager: EntityManager,
    booking: BookingEntity,
    items: PreparedBookingItem[],
  ): Promise<BookingItemEntity[]> {
    const repo = manager.getRepository(BookingItemEntity);
    const created: BookingItemEntity[] = [];

    for (const prepared of items) {
      const item = await repo.save(
        repo.create({
          booking_id: booking.id,
          room_type_id: prepared.room.id,
          room_name_snapshot: prepared.room.name,
          quantity: prepared.quantity,
          adults: prepared.adults,
          children: prepared.children,
          unit_price_snapshot: prepared.unit_price_snapshot,
          subtotal: prepared.subtotal,
        }),
      );

      await this.nightsService.createMany(manager, item, prepared.nights);
      created.push(item);
    }

    return created;
  }

  async findByBooking(
    bookingId: string,
    requester: Requester,
  ): Promise<BookingItemResponseDto[]> {
    await this.assertBookingReadable(bookingId, requester);

    const items = await this.itemRepo.find({
      where: { booking_id: bookingId },
      relations: { nights: true },
      order: { created_at: 'ASC' },
    });

    return items.map((item) => BookingItemResponseDto.fromEntity(item));
  }

  async findOne(
    bookingId: string,
    itemId: string,
    requester: Requester,
  ): Promise<BookingItemResponseDto> {
    await this.assertBookingReadable(bookingId, requester);

    const item = await this.itemRepo.findOne({
      where: { id: itemId, booking_id: bookingId },
      relations: { nights: true },
    });

    if (!item) {
      throw new NotFoundException(this.i18n.t('errors.bookingItem.notFound'));
    }

    return BookingItemResponseDto.fromEntity(item);
  }

  // Used by BookingsService when releasing inventory on cancellation or
  // expiration. The caller owns the transaction.
  async findItemsWithNights(
    manager: EntityManager,
    bookingId: string,
  ): Promise<BookingItemEntity[]> {
    return manager.getRepository(BookingItemEntity).find({
      where: { booking_id: bookingId },
      relations: { nights: true },
    });
  }
}
