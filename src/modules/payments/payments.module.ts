import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BookingsModule } from '../bookings/bookings.module.js';
import { BookingEntity } from '../bookings/entities/booking.entity.js';
import { PartnerEntity } from '../partners/entities/partner.entity.js';
import {
  AdminCashController,
  PartnerCashController,
} from './cash-collection.controller.js';
import { PaymentEntity } from './entities/payment.entity.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { CashProvider } from './providers/cash.provider.js';
import { MomoProvider } from './providers/momo.provider.js';
import { PaymentProviderRegistry } from './providers/payment-provider.registry.js';
import { StripeProvider } from './providers/stripe.provider.js';
import {
  MomoCallbackController,
  StripeWebhookController,
} from './providers.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PaymentEntity,
      BookingEntity,
      PartnerEntity,
    ]),
    BookingsModule,
  ],
  controllers: [
    PaymentsController,
    StripeWebhookController,
    MomoCallbackController,
    PartnerCashController,
    AdminCashController,
  ],
  providers: [
    PaymentsService,
    CashProvider,
    StripeProvider,
    MomoProvider,
    PaymentProviderRegistry,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
