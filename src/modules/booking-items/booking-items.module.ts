import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingItemNightsModule } from '../booking-item-nights/booking-item-nights.module.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { BookingItemsController } from './booking-items.controller.js';
import { BookingItemsService } from './booking-items.service.js';
import { BookingItemEntity } from './entities/booking-item.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([BookingItemEntity, BookingEntity]),
    BookingItemNightsModule,
  ],
  controllers: [BookingItemsController],
  providers: [BookingItemsService],
  exports: [BookingItemsService],
})
export class BookingItemsModule {}
