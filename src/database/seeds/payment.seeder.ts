import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { PaymentMethod } from '../../common/enums/payment.enum.js';
import { RefundStatus } from '../../common/enums/refund.enum.js';
import { BookingEntity } from '../../modules/bookings/entities/booking.entity.js';
import { PaymentEntity } from '../../modules/payments/entities/payment.entity.js';
import { RefundEntity } from '../../modules/refunds/entities/refund.entity.js';
import { SeedContext } from './seed.context.js';
import { BOOKINGS, BookingSeed, HOTELS, PaymentSeed } from './seed-data.js';
import {
  addDays,
  dayOffset,
  instantAt,
  logger,
  seedId,
} from './seed.utils.js';

export default class PaymentSeeder implements Seeder {
  private readonly log = logger('Payment');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    let created = 0;
    let refunds = 0;

    for (const booking of BOOKINGS) {
      if (!booking.payment) {
        continue;
      }

      const bookingId = this.context.bookingId(booking.key);

      const existing = await dataSource.getRepository(PaymentEntity).findOne({
        where: { booking_id: bookingId },
        select: { id: true },
      });

      if (existing) {
        continue;
      }

      const result = await dataSource.transaction((manager) =>
        this.createPayment(manager, booking, bookingId),
      );

      created += 1;
      refunds += result.refunds;
    }

    this.log.info(`payments created: ${created}, refunds created: ${refunds}`);
  }

  private async createPayment(
    manager: import('typeorm').EntityManager,
    booking: BookingSeed,
    bookingId: string,
  ): Promise<{ refunds: number }> {
    const bookingRepo = manager.getRepository(BookingEntity);
    const paymentRepo = manager.getRepository(PaymentEntity);
    const refundRepo = manager.getRepository(RefundEntity);

    const bookingRow = await bookingRepo.findOne({ where: { id: bookingId } });

    if (!bookingRow) {
      throw new Error(`[Seeder] Booking ${booking.key} not found`);
    }

    const payment = booking.payment as PaymentSeed;
    const createdAt = new Date(
      Date.parse(bookingRow.created_at.toISOString()) + 5 * 60_000,
    );
    const collectedById = this.collectorUserId(booking);
    const isCash = payment.method === 'CASH';

    const values: Partial<PaymentEntity> = {
      id: seedId(`payment:${booking.key}`),
      booking_id: bookingId,
      amount: bookingRow.total_amount,
      currency: bookingRow.currency,
      payment_method: isCash ? PaymentMethod.CASH : PaymentMethod.STRIPE,
      status: payment.status,
      provider: isCash ? PaymentMethod.CASH : PaymentMethod.STRIPE,
      transaction_reference: null,
      provider_reference: null,
      payment_url: null,
      failure_reason: null,
      paid_at: null,
      failed_at: null,
      collected_by_id: null,
      collected_at: null,
      created_at: createdAt,
    };

    if (payment.status === 'FAILED') {
      values.failed_at = new Date(createdAt.getTime() + 30 * 60_000);
      values.failure_reason = 'Development seed: declined test card';
    }

    if (payment.status === 'SUCCESS' || payment.status === 'REFUNDED') {
      const paidAt = this.paidAt(booking, isCash);

      values.paid_at = paidAt;
      values.transaction_reference = `dev-seed-txn-${booking.key}`;
      // Provider identifiers are clearly marked as development references, so
      // they can never be confused with a real gateway transaction.
      values.provider_reference = isCash
        ? null
        : `dev-seed-stripe-pi-${booking.key}`;

      if (isCash) {
        values.collected_by_id = collectedById;
        values.collected_at = paidAt;
      }
    }

    const saved = await paymentRepo.save(paymentRepo.create(values));
    await paymentRepo.update(saved.id, { created_at: createdAt });

    if (payment.status !== 'REFUNDED') {
      return { refunds: 0 };
    }

    const cancelledAt = bookingRow.cancelled_at ?? new Date();
    const refund = refundRepo.create({
      id: seedId(`refund:${booking.key}`),
      payment_id: saved.id,
      amount: bookingRow.refundable_amount,
      currency: bookingRow.currency,
      status: RefundStatus.SUCCEEDED,
      reason: bookingRow.cancellation_reason ?? 'Booking cancelled',
      provider_refund_id: `dev-seed-stripe-re-${booking.key}`,
      idempotency_key: `dev-seed-refund-${booking.key}`,
      failure_reason: null,
      requested_at: cancelledAt,
      processed_at: new Date(cancelledAt.getTime() + 5 * 60_000),
      failed_at: null,
      processed_by_id: null,
      created_at: cancelledAt,
    });

    await refundRepo.save(refund);

    return { refunds: 1 };
  }

  // Cash is collected by the partner that owns the hotel, matching the
  // confirmCashCollection() rule that never lets a customer mark it collected.
  private collectorUserId(booking: BookingSeed): string {
    const hotel = HOTELS.find((item) => item.key === booking.hotelKey);

    if (!hotel) {
      throw new Error(`[Seeder] Unknown hotel ${booking.hotelKey}`);
    }

    return this.context.userId(hotel.partnerKey);
  }

  private paidAt(booking: BookingSeed, isCash: boolean): Date {
    const checkIn = dayOffset(booking.checkInOffset);

    if (isCash) {
      // Paid at the front desk on the check-in day.
      return instantAt(checkIn, '15:00:00');
    }

    // Online payments settle shortly after the booking is created.
    const createdDay = addDays(checkIn, -booking.createdDaysBeforeCheckIn);

    return instantAt(createdDay, '09:40:00');
  }
}
