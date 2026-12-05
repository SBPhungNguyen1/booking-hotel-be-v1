import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { AdminReviewsController } from './admin-reviews.controller.js';
import { ReviewEntity } from './entities/review.entity.js';
import { PartnerReviewsController } from './partner-reviews.controller.js';
import { PublicHotelReviewsController } from './public-hotel-reviews.controller.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ReviewEntity,
      BookingEntity,
      HotelEntity,
      PartnerEntity,
    ]),
  ],
  controllers: [
    ReviewsController,
    PublicHotelReviewsController,
    PartnerReviewsController,
    AdminReviewsController,
  ],
  providers: [ReviewsService],
  // HotelsService reads bulk rating aggregates through this export. The
  // dependency direction stays Hotels -> Reviews, so there is no cycle.
  exports: [ReviewsService],
})
export class ReviewsModule {}
