import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { addMoney, multiplyMoney } from '../../common/utils/money.util.js';
import { BookingItemNightEntity } from '../../modules/booking-item-nights/entities/booking-item-night.entity.js';
import { BookingItemEntity } from '../../modules/booking-items/entities/booking-item.entity.js';
import { BookingEntity } from '../../modules/bookings/entities/booking.entity.js';
import { BookingStatusHistoryEntity } from '../../modules/bookings/entities/booking-status-history.entity.js';
import { UserEntity } from '../../modules/users/entities/user.entity.js';
import { SeedContext } from './seed.context.js';
import {
  BOOKINGS,
  BookingSeed,
  inventoryPrice,
  roomType,
  stayDatesOf,
} from './seed-data.js';
import {
  addDays,
  dayOffset,
  instantAt,
  logger,
  money,
  seedBookingCode,
  seedId,
} from './seed.utils.js';

interface CustomerView {
  full_name: string;
  email: string;
  phone: string;
}

const PENDING_EXPIRY_MINUTES = 13;

export default class BookingSeeder implements Seeder {
  private readonly log = logger('Booking');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const customers = await this.loadCustomers(dataSource);
    let created = 0;

    for (const booking of BOOKINGS) {
      const existing = await dataSource.getRepository(BookingEntity).findOne({
        where: { booking_code: seedBookingCode(booking.key) },
        select: { id: true },
      });

      if (existing) {
        this.context.bookings.set(booking.key, existing.id);
        continue;
      }

      const customer = customers.get(booking.customerKey);

      if (!customer) {
        throw new Error(
          `[Seeder] Missing customer "${booking.customerKey}" for booking ${booking.key}`,
        );
      }

      const bookingId = await dataSource.transaction((manager) =>
        this.createBooking(manager, booking, customer),
      );

      this.context.bookings.set(booking.key, bookingId);
      created += 1;
    }

    this.log.info(`bookings created: ${created}`);
  }

  private async loadCustomers(
    dataSource: DataSource,
  ): Promise<Map<string, CustomerView>> {
    const customers = new Map<string, CustomerView>();
    const userRepo = dataSource.getRepository(UserEntity);
    const keys = [...this.context.users.keys()].filter((key) =>
      key.startsWith('customer'),
    );

    for (const key of keys) {
      const user = await userRepo.findOne({
        where: { id: this.context.userId(key) },
        select: { id: true, full_name: true, email: true, phone: true },
      });

      if (user) {
        customers.set(key, {
          full_name: user.full_name,
          email: user.email,
          phone: user.phone ?? '0900000000',
        });
      }
    }

    return customers;
  }

  private async createBooking(
    manager: import('typeorm').EntityManager,
    seed: BookingSeed,
    customer: CustomerView,
  ): Promise<string> {
    const bookingRepo = manager.getRepository(BookingEntity);
    const itemRepo = manager.getRepository(BookingItemEntity);
    const nightRepo = manager.getRepository(BookingItemNightEntity);
    const historyRepo = manager.getRepository(BookingStatusHistoryEntity);

    const checkIn = dayOffset(seed.checkInOffset);
    const checkOut = dayOffset(seed.checkOutOffset);
    const nights = stayDatesOf(seed);

    if (nights.length === 0) {
      throw new Error(`[Seeder] Booking ${seed.key} has no nights`);
    }

    const items = seed.rooms.map((roomSeed) => {
      const room = roomType(roomSeed.roomKey);
      const roomId = this.context.roomTypeId(roomSeed.roomKey);
      const nightRows = nights.map((date) => {
        const unitPrice = money(inventoryPrice(roomSeed.roomKey, date));

        return {
          id: seedId(`booking-night:${seed.key}:${roomSeed.roomKey}:${date}`),
          stay_date: date,
          unitPrice,
          quantity: roomSeed.quantity,
          subtotal: multiplyMoney(unitPrice, roomSeed.quantity),
        };
      });

      return {
        id: seedId(`booking-item:${seed.key}:${roomSeed.roomKey}`),
        roomId,
        roomName: room.name,
        quantity: roomSeed.quantity,
        adults: roomSeed.adults,
        children: roomSeed.children,
        unitPrice: nightRows[0].unitPrice,
        subtotal: addMoney(nightRows.map((night) => night.subtotal)),
        nights: nightRows,
      };
    });

    const subtotal = addMoney(items.map((item) => item.subtotal));
    const total = subtotal;
    const customerId = this.context.userId(seed.customerKey);
    const createdAt = instantAt(
      addDays(checkIn, -seed.createdDaysBeforeCheckIn),
      '09:30:00',
    );
    const isRefunded = seed.payment?.status === 'REFUNDED';
    const isPaid =
      seed.payment?.status === 'SUCCESS' || seed.payment?.status === 'REFUNDED';

    const confirmedAt = isPaid
      ? new Date(createdAt.getTime() + 10 * 60_000)
      : null;
    const cancelledAt = seed.cancelDaysBeforeCheckIn
      ? instantAt(addDays(checkIn, -seed.cancelDaysBeforeCheckIn), '15:00:00')
      : null;
    const completedAt =
      seed.status === BookingStatus.COMPLETED
        ? instantAt(checkOut, '12:30:00')
        : null;

    for (const roomSeed of seed.rooms) {
      if (roomType(roomSeed.roomKey).hotelKey !== seed.hotelKey) {
        throw new Error(
          `[Seeder] Booking ${seed.key}: room ${roomSeed.roomKey} belongs to another hotel`,
        );
      }
    }

    const booking = bookingRepo.create({
      id: seedId(`booking:${seed.key}`),
      booking_code: seedBookingCode(seed.key),
      customer_id: customerId,
      status: seed.status,
      check_in_date: checkIn,
      check_out_date: checkOut,
      adults: seed.rooms.reduce((totalAdults, room) => totalAdults + room.adults, 0),
      children: seed.rooms.reduce(
        (totalChildren, room) => totalChildren + room.children,
        0,
      ),
      guest_name: customer.full_name,
      guest_email: customer.email,
      guest_phone: customer.phone,
      subtotal,
      discount_amount: '0.00',
      total_amount: total,
      currency: 'VND',
      special_requests: seed.specialRequests ?? null,
      expires_at: this.expiresAt(seed),
      confirmed_at: confirmedAt,
      cancelled_at: cancelledAt,
      completed_at: completedAt,
      cancellation_policy_id: this.context.cancellationPolicyId,
      cancellation_policy_snapshot: this.context.cancellationPolicySnapshot,
      cancellation_reason: seed.cancelReason ?? null,
      cancellation_fee: '0.00',
      refundable_amount: isRefunded ? total : '0.00',
      created_at: createdAt,
    });

    const savedBooking = await bookingRepo.save(booking);

    for (const item of items) {
      await itemRepo.save(
        itemRepo.create({
          id: item.id,
          booking_id: savedBooking.id,
          room_type_id: item.roomId,
          room_name_snapshot: item.roomName,
          quantity: item.quantity,
          adults: item.adults,
          children: item.children,
          unit_price_snapshot: item.unitPrice,
          subtotal: item.subtotal,
          created_at: createdAt,
        }),
      );

      await nightRepo.save(
        item.nights.map((night) =>
          nightRepo.create({
            id: night.id,
            booking_item_id: item.id,
            stay_date: night.stay_date,
            unit_price: night.unitPrice,
            quantity: night.quantity,
            subtotal: night.subtotal,
            created_at: createdAt,
          }),
        ),
      );
    }

    await historyRepo.save(
      this.buildHistory(
        seed,
        { createdAt, confirmedAt, completedAt, cancelledAt },
        customerId,
      ).map((entry) =>
        historyRepo.create({
          id: seedId(`booking-history:${seed.key}:${entry.new_status}`),
          booking_id: savedBooking.id,
          changed_by: entry.changed_by,
          old_status: entry.old_status,
          new_status: entry.new_status,
          note: entry.note,
          created_at: entry.created_at,
        }),
      ),
    );

    // Every seeded booking stays inside one hotel so a later review can be
    // resolved from the booking items.
    this.context.hotelId(seed.hotelKey);

    // CreateDateColumn values are applied explicitly after insert because the
    // column default would otherwise overwrite the historical timestamp.
    await bookingRepo.update(savedBooking.id, { created_at: createdAt });

    return savedBooking.id;
  }

  private expiresAt(seed: BookingSeed): Date | null {
    if (seed.status === BookingStatus.PENDING) {
      return new Date(Date.now() + PENDING_EXPIRY_MINUTES * 60_000);
    }

    if (seed.status === BookingStatus.EXPIRED) {
      return new Date(
        Date.now() - Math.abs(seed.createdDaysBeforeCheckIn + 2) * 86_400_000,
      );
    }

    return null;
  }

  private buildHistory(
    seed: BookingSeed,
    stamps: {
      createdAt: Date;
      confirmedAt: Date | null;
      completedAt: Date | null;
      cancelledAt: Date | null;
    },
    customerId: string,
  ): Array<{
    old_status: BookingStatus | null;
    new_status: BookingStatus;
    changed_by: string | null;
    note: string;
    created_at: Date;
  }> {
    type HistoryEntry = {
      old_status: BookingStatus | null;
      new_status: BookingStatus;
      changed_by: string | null;
      note: string;
      created_at: Date;
    };

    const history: HistoryEntry[] = [
      {
        old_status: null,
        new_status: BookingStatus.PENDING,
        changed_by: customerId,
        note: 'Booking created',
        created_at: stamps.createdAt,
      },
    ];

    if (stamps.confirmedAt) {
      history.push({
        old_status: BookingStatus.PENDING,
        new_status: BookingStatus.CONFIRMED,
        changed_by: customerId,
        note: 'Payment completed',
        created_at: stamps.confirmedAt,
      });
    }

    if (stamps.completedAt) {
      history.push({
        old_status: BookingStatus.CONFIRMED,
        new_status: BookingStatus.COMPLETED,
        changed_by: null,
        note: 'Booking completed after check-out',
        created_at: stamps.completedAt,
      });
    }

    if (stamps.cancelledAt) {
      history.push({
        old_status: stamps.confirmedAt
          ? BookingStatus.CONFIRMED
          : BookingStatus.PENDING,
        new_status: BookingStatus.CANCELLED,
        changed_by: customerId,
        note: seed.cancelReason ?? 'Booking cancelled',
        created_at: stamps.cancelledAt,
      });
    }

    if (seed.status === BookingStatus.EXPIRED) {
      history.push({
        old_status: BookingStatus.PENDING,
        new_status: BookingStatus.EXPIRED,
        changed_by: null,
        note: 'Booking expired',
        created_at: new Date(stamps.createdAt.getTime() + 30 * 60_000),
      });
    }

    return history;
  }
}
