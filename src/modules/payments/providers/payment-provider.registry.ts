import { BadRequestException, Injectable } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';

import { PaymentMethod } from '../../../common/enums/payment.enum.js';
import { CashProvider } from './cash.provider.js';
import { MomoProvider } from './momo.provider.js';
import { isRefundPaymentProvider } from './payment-provider.types.js';
import type {
  PaymentProvider,
  RefundPaymentProvider,
} from './payment-provider.types.js';
import { StripeProvider } from './stripe.provider.js';

@Injectable()
export class PaymentProviderRegistry {
  private readonly providers: Map<PaymentMethod, PaymentProvider>;

  constructor(
    cashProvider: CashProvider,
    stripeProvider: StripeProvider,
    momoProvider: MomoProvider,
    private readonly i18n: I18nService,
  ) {
    this.providers = new Map<PaymentMethod, PaymentProvider>([
      [PaymentMethod.CASH, cashProvider],
      [PaymentMethod.STRIPE, stripeProvider],
      [PaymentMethod.MOMO, momoProvider],
    ]);
  }

  // Returns a usable provider or fails with a clear error. There is no silent
  // fallback to another provider or to a mock.
  get(method: PaymentMethod): PaymentProvider {
    const provider = this.providers.get(method);

    if (!provider) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidMethod'),
      );
    }

    if (!provider.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerDisabled', {
          args: { provider: method },
        }),
      );
    }

    return provider;
  }

  getOnlineProvider(method: PaymentMethod): PaymentProvider {
    if (method !== PaymentMethod.STRIPE && method !== PaymentMethod.MOMO) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidMethod'),
      );
    }

    return this.get(method);
  }

  /**
   * Returns an online provider that can reverse a captured payment. CASH has
   * no external refund API and is intentionally rejected here.
   */
  getRefundProvider(method: PaymentMethod): RefundPaymentProvider {
    const provider = this.getOnlineProvider(method);

    if (!isRefundPaymentProvider(provider)) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.providerNotRefundable', {
          args: { provider: method },
        }),
      );
    }

    return provider;
  }
}
