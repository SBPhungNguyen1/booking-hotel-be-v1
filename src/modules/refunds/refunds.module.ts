import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingItemEntity } from '../booking-items/entities/booking-item.entity.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { PaymentEntity } from '../payments/entities/payment.entity.js';
import { PaymentProvidersModule } from '../payments/providers/payment-providers.module.js';
import { RefundEntity } from './entities/refund.entity.js';
import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      RefundEntity,
      PaymentEntity,
      BookingEntity,
      BookingItemEntity,
      PartnerEntity,
    ]),
    // The provider registry lives in its own module so RefundsModule never has
    // to import PaymentsModule, which itself depends on bookings.
    PaymentProvidersModule,
  ],
  controllers: [RefundsController],
  providers: [RefundsService],
  exports: [RefundsService],
})
export class RefundsModule {}
