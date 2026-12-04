import { Injectable, NotFoundException } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';

import { RoleEnum } from '../../common/enums/roles.enum.js';
import type { AuthenticatedUser } from '../../common/types/request-with-user.type.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import type { BookingItemNightInput } from '../booking-items/booking-item.types.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingItemNightResponseDto } from './dto/booking-item-night-response.dto.js';
import { BookingItemNightEntity } from './entities/booking-item-night.entity.js';

type Requester = Pick<AuthenticatedUser, 'sub' | 'roles'>;

@Injectable()
export class BookingItemNightsService {
  constructor(
    @InjectRepository(BookingItemNightEntity)
    private readonly nightRepo: Repository<BookingItemNightEntity>,

    @InjectRepository(BookingItemEntity)
    private readonly itemRepo: Repository<BookingItemEntity>,

    @InjectRepository(BookingEntity)
    private readonly bookingRepo: Repository<BookingEntity>,

    private readonly i18n: I18nService,
  ) {}

  private isAdmin(requester: Requester): boolean {
    return requester.roles?.includes(RoleEnum.ADMIN) ?? false;
  }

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

  // Called only by BookingItemsService inside the booking transaction.
  async createMany(
    manager: EntityManager,
    item: BookingItemEntity,
    nights: BookingItemNightInput[],
  ): Promise<BookingItemNightEntity[]> {
    if (nights.length === 0) {
      return [];
    }

    const repo = manager.getRepository(BookingItemNightEntity);
    const records = nights.map((night) =>
      repo.create({
        booking_item_id: item.id,
        stay_date: night.stay_date,
        unit_price: night.unit_price,
        quantity: night.quantity,
        subtotal: night.subtotal,
      }),
    );

    return repo.save(records);
  }

  async findByItem(
    bookingId: string,
    itemId: string,
    requester: Requester,
  ): Promise<BookingItemNightResponseDto[]> {
    await this.assertBookingReadable(bookingId, requester);

    const item = await this.itemRepo.findOne({
      where: { id: itemId, booking_id: bookingId },
      select: { id: true },
    });

    if (!item) {
      throw new NotFoundException(this.i18n.t('errors.bookingItem.notFound'));
    }

    const nights = await this.nightRepo.find({
      where: { booking_item_id: itemId },
      order: { stay_date: 'ASC' },
    });

    return nights.map((night) => BookingItemNightResponseDto.fromEntity(night));
  }
}
