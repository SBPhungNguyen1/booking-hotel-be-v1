import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingItemNightsController } from './booking-item-nights.controller.js';
import { BookingItemNightsService } from './booking-item-nights.service.js';
import { BookingItemNightEntity } from './entities/booking-item-night.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BookingItemNightEntity,
      BookingItemEntity,
      BookingEntity,
    ]),
  ],
  controllers: [BookingItemNightsController],
  providers: [BookingItemNightsService],
  exports: [BookingItemNightsService],
})
export class BookingItemNightsModule {}
