import { Module } from '@nestjs/common';

import { CashProvider } from './cash.provider.js';
import { MomoProvider } from './momo.provider.js';
import { PaymentProviderRegistry } from './payment-provider.registry.js';
import { StripeProvider } from './stripe.provider.js';

// Kept separate from PaymentsModule so RefundsModule can reach the provider
// registry without importing PaymentsModule (which itself depends on
// BookingsModule). This avoids a module cycle:
// Bookings -> Refunds -> PaymentProviders, Payments -> Bookings + Refunds.
@Module({
  providers: [
    CashProvider,
    StripeProvider,
    MomoProvider,
    PaymentProviderRegistry,
  ],
  exports: [PaymentProviderRegistry],
})
export class PaymentProvidersModule {}
