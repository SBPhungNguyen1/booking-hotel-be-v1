import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundEntity } from '../refunds/entities/refund.entity.js';
import { UserEntity } from '../users/entities/user.entity.js';
import { AdminDashboardController } from './admin-dashboard.controller.js';
import { AdminDashboardService } from './admin-dashboard.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserEntity,
      HotelEntity,
      BookingEntity,
      PaymentEntity,
      RefundEntity,
    ]),
  ],
  controllers: [AdminDashboardController],
  providers: [AdminDashboardService],
})
export class AdminDashboardModule {}
