import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { HotelEntity } from '../hotels/entities/hotel.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { RefundEntity } from '../refunds/entities/refund.entity.js';
import { PartnerDashboardController } from './partner-dashboard.controller.js';
import { PartnerDashboardService } from './partner-dashboard.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PartnerEntity,
      HotelEntity,
      BookingEntity,
      PaymentEntity,
      RefundEntity,
    ]),
  ],
  controllers: [PartnerDashboardController],
  providers: [PartnerDashboardService],
})
export class PartnerDashboardModule {}
