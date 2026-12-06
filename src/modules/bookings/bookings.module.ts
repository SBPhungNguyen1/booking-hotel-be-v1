import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingItemsModule } from '../booking-items/booking-items.module.js';
import { CancellationPoliciesModule } from '../cancellation-policies/cancellation-policies.module.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundsModule } from '../refunds/refunds.module.js';
import { RoomInventoriesModule } from '../room-inventories/room-inventories.module.js';
import { RoomEntity } from '../rooms/entities/room.entity.js';
import { AdminBookingsController } from './admin-bookings.controller.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { PartnerBookingsController } from './partner-bookings.controller.js';
import { BookingStatusHistoryEntity } from './entities/booking-status-history.entity.js';
import { BookingEntity } from './entities/booking.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BookingEntity,
      BookingStatusHistoryEntity,
      HotelEntity,
      RoomEntity,
      PaymentEntity,
      PartnerEntity,
      BookingItemEntity,
    ]),
    RoomInventoriesModule,
    BookingItemsModule,
    CancellationPoliciesModule,
    RefundsModule,
  ],
  controllers: [
    BookingsController,
    AdminBookingsController,
    PartnerBookingsController,
  ],
  providers: [BookingsService],
  exports: [BookingsService],
})
export class BookingsModule {}
