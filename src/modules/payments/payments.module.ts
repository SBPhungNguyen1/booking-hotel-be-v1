import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingsModule } from '../bookings/bookings.module.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import { RefundsModule } from '../refunds/refunds.module.js';
import {
  AdminCashController,
  PartnerCashController,
} from './cash-collection.controller.js';
import { PaymentEntity } from './entities/payment.entity.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PaymentProvidersModule } from './providers/payment-providers.module.js';
import {
  MomoCallbackController,
  StripeWebhookController,
} from './providers.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([PaymentEntity, BookingEntity, PartnerEntity]),
    BookingsModule,
    RefundsModule,
    PaymentProvidersModule,
  ],
  controllers: [
    PaymentsController,
    StripeWebhookController,
    MomoCallbackController,
    PartnerCashController,
    AdminCashController,
  ],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
