import { BadRequestException, Injectable } from '@nestjs/common';
import { I18nService } from '@nestjs/i18n';

import { PaymentMethod } from '../../../common/enums/payment.enum.js';
import type {
  PaymentProvider,
  ProviderPaymentContext,
  ProviderSession,
  VerifiedPaymentResult,
} from './payment-provider.types.js';

/**
 * Cash is paid at the hotel. This provider never creates an external session
 * and never produces a payment URL; a Partner or Admin records the actual
 * collection later.
 */
@Injectable()
export class CashProvider implements PaymentProvider {
  readonly method = PaymentMethod.CASH;

  constructor(private readonly i18n: I18nService) {}

  isConfigured(): boolean {
    return true;
  }

  createSession(
    _context: ProviderPaymentContext,
  ): Promise<ProviderSession> {
    return Promise.resolve({
      provider: PaymentMethod.CASH,
      providerReference: null,
      paymentUrl: null,
    });
  }

  verifyWebhook(): VerifiedPaymentResult {
    throw new BadRequestException(
      this.i18n.t('errors.payment.cashHasNoCallback'),
    );
  }
}
