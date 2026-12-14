import { DataSource } from 'typeorm';
import { Seeder } from 'typeorm-extension';

import { BookingStatus } from '../../common/enums/booking.enum.js';
import { BookingEntity } from '../../modules/bookings/entities/booking.entity.js';
import { ReviewEntity } from '../../modules/reviews/entities/review.entity.js';
import { SeedContext } from './seed.context.js';
import { BOOKINGS, REVIEWS } from './seed-data.js';
import {
  addDays,
  compareToToday,
  instantAt,
  logger,
  seedId,
} from './seed.utils.js';

/**
 * Reviews are only created for eligible COMPLETED bookings: the booking must
 * belong to the reviewing customer, check-out must be in the past and the
 * hotel is resolved from the booking itself. Every rule below mirrors
 * ReviewsService.create().
 */
export default class ReviewSeeder implements Seeder {
  private readonly log = logger('Review');

  constructor(private readonly context: SeedContext) {}

  async run(dataSource: DataSource): Promise<void> {
    const bookingRepo = dataSource.getRepository(BookingEntity);
    const reviewRepo = dataSource.getRepository(ReviewEntity);
    let created = 0;

    for (const seed of REVIEWS) {
      const plan = BOOKINGS.find((booking) => booking.key === seed.bookingKey);

      if (!plan) {
        throw new Error(`[Seeder] Unknown booking ${seed.bookingKey}`);
      }

      const bookingId = this.context.bookingId(seed.bookingKey);
      const booking = await bookingRepo.findOne({ where: { id: bookingId } });

      if (!booking) {
        throw new Error(`[Seeder] Booking ${seed.bookingKey} not found`);
      }

      const expectedCustomerId = this.context.userId(plan.customerKey);
      const expectedHotelId = this.context.hotelId(plan.hotelKey);

      if (booking.customer_id !== expectedCustomerId) {
        throw new Error(
          `[Seeder] Review ${seed.key}: booking customer does not match`,
        );
      }

      if (booking.status !== BookingStatus.COMPLETED) {
        throw new Error(
          `[Seeder] Review ${seed.key}: booking ${seed.bookingKey} is ${booking.status}`,
        );
      }

      if (compareToToday(booking.check_out_date) > 0) {
        throw new Error(
          `[Seeder] Review ${seed.key}: booking ${seed.bookingKey} has not checked out`,
        );
      }

      const existing = await reviewRepo.findOne({
        where: { booking_id: bookingId },
        withDeleted: true,
        select: { id: true },
      });

      if (existing) {
        continue;
      }

      const reviewCreatedAt = instantAt(
        addDays(booking.check_out_date, seed.createdDaysAfterCheckOut),
        '10:00:00',
      );
      const repliedAt =
        seed.partnerReply && seed.repliedDaysAfterReview !== undefined
          ? instantAt(
              addDays(
                booking.check_out_date,
                seed.createdDaysAfterCheckOut + seed.repliedDaysAfterReview,
              ),
              '11:00:00',
            )
          : null;

      const review = await reviewRepo.save(
        reviewRepo.create({
          id: seedId(`review:${seed.key}`),
          booking_id: bookingId,
          customer_id: expectedCustomerId,
          hotel_id: expectedHotelId,
          rating: seed.rating,
          comment: seed.comment,
          partner_reply: seed.partnerReply ?? null,
          replied_at: repliedAt,
          created_at: reviewCreatedAt,
        }),
      );

      await reviewRepo.update(review.id, { created_at: reviewCreatedAt });
      created += 1;
    }

    this.log.info(`reviews created: ${created}`);
  }
}
