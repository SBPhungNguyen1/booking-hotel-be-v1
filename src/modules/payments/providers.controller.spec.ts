import { BadRequestException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';

import { PaymentMethod } from '../../common/enums/payment.enum.js';
import { StripeWebhookController } from './providers.controller.js';
import type { PaymentsService } from './payments.service.js';

const asRequest = (value: unknown) => value as RawBodyRequest<Request>;

describe('StripeWebhookController', () => {
  const paymentsService = { handleProviderCallback: vi.fn() };

  let controller: StripeWebhookController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new StripeWebhookController(
      paymentsService as unknown as PaymentsService,
    );
  });

  it('rejects a request without the raw body', () => {
    expect(() =>
      controller.stripe(
        asRequest({
          method: 'POST',
          originalUrl: '/api/payments/stripe/webhook',
          headers: { 'stripe-signature': 't=1,v1=abc' },
        }),
      ),
    ).toThrow(BadRequestException);

    expect(paymentsService.handleProviderCallback).not.toHaveBeenCalled();
  });

  it('forwards the raw body and the signature headers to the service', async () => {
    const rawBody = Buffer.from('{"id":"evt_1"}');
    const headers = { 'stripe-signature': 't=1,v1=abc' };
    paymentsService.handleProviderCallback.mockResolvedValue({
      received: true,
      outcome: 'PROCESSED',
      payment_id: 'payment-1',
    });

    const result = await controller.stripe(
      asRequest({
        method: 'POST',
        originalUrl: '/api/payments/stripe/webhook',
        headers,
        rawBody,
      }),
    );

    expect(paymentsService.handleProviderCallback).toHaveBeenCalledWith(
      PaymentMethod.STRIPE,
      rawBody,
      headers,
    );
    expect(result.outcome).toBe('PROCESSED');
  });
});
