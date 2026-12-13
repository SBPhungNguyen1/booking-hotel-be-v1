import { BadRequestException } from '@nestjs/common';
import type { I18nService } from '@nestjs/i18n';
import { createHmac } from 'node:crypto';

import { MomoProvider } from './providers/momo.provider.js';
import { StripeProvider } from './providers/stripe.provider.js';

const i18n = {
  t: (key: string) => key,
} as unknown as I18nService;

const config = (values: Record<string, string>) =>
  ({
    get: (key: string) => values[key],
  }) as never;

describe('MoMo provider', () => {
  const partnerCode = 'MOMO';
  const accessKey = 'access-key';
  const secretKey = 'secret-key';

  const provider = new MomoProvider(
    config({
      MOMO_ENABLED: 'true',
      MOMO_PARTNER_CODE: partnerCode,
      MOMO_ACCESS_KEY: accessKey,
      MOMO_SECRET_KEY: secretKey,
      MOMO_ENDPOINT: 'https://test-payment.momo.vn/v2/gateway/api/create',
      MOMO_REDIRECT_URL: 'http://localhost:3000/momo-return',
      MOMO_IPN_URL: 'http://localhost:3001/api/payments/momo/callback',
    }),
    i18n,
  );

  const sign = (raw: string) =>
    createHmac('sha256', secretKey).update(raw).digest('hex');

  const callback = (overrides: Record<string, unknown> = {}) => {
    const body = {
      partnerCode,
      orderId: 'order-1',
      requestId: 'request-1',
      amount: 150000,
      orderInfo: 'Booking BK-1',
      orderType: 'momo_wallet',
      transId: 987654,
      resultCode: 0,
      message: 'Successful.',
      payType: 'qr',
      responseTime: 1733400000000,
      extraData: '',
      ...overrides,
    };

    const raw =
      `accessKey=${accessKey}` +
      `&amount=${String(body.amount)}` +
      `&extraData=${String(body.extraData)}` +
      `&message=${String(body.message)}` +
      `&orderId=${String(body.orderId)}` +
      `&orderInfo=${String(body.orderInfo)}` +
      `&orderType=${String(body.orderType)}` +
      `&partnerCode=${String(body.partnerCode)}` +
      `&payType=${String(body.payType)}` +
      `&requestId=${String(body.requestId)}` +
      `&responseTime=${String(body.responseTime)}` +
      `&resultCode=${String(body.resultCode)}` +
      `&transId=${String(body.transId)}`;

    return { body: { ...body, signature: sign(raw) }, raw };
  };

  it('verifies a signed successful callback and converts the amount', () => {
    const { body } = callback();
    const result = provider.verifyWebhook(Buffer.from(JSON.stringify(body)));

    expect(result.status).toBe('SUCCESS');
    expect(result.amount).toBe('150000.00');
    expect(result.currency).toBe('VND');
    expect(result.transactionReference).toBe('987654');
    expect(result.providerReference).toBe('order-1');
  });

  it('maps a failed result code to FAILED without a transaction reference', () => {
    const { body } = callback({ resultCode: 1006, message: 'Failed.' });
    const result = provider.verifyWebhook(Buffer.from(JSON.stringify(body)));

    expect(result.status).toBe('FAILED');
    expect(result.transactionReference).toBeNull();
  });

  it('rejects a tampered callback signature', () => {
    const { body } = callback();
    body.signature = 'deadbeef';

    expect(() =>
      provider.verifyWebhook(Buffer.from(JSON.stringify(body))),
    ).toThrow(BadRequestException);
  });

  it('rejects a fractional amount that MoMo cannot represent', async () => {
    await expect(
      provider.createSession({
        paymentId: 'payment-1',
        bookingId: 'booking-1',
        bookingCode: 'BK-1',
        amount: '150000.50',
        currency: 'VND',
        description: 'Booking BK-1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Stripe provider', () => {
  const webhookSecret = 'whsec_test_secret';

  const provider = new StripeProvider(
    config({
      STRIPE_ENABLED: 'true',
      STRIPE_SECRET_KEY: 'sk_test_secret',
      STRIPE_WEBHOOK_SECRET: webhookSecret,
      STRIPE_CURRENCY: 'VND',
      STRIPE_SUCCESS_URL: 'http://localhost:3000/success',
      STRIPE_CANCEL_URL: 'http://localhost:3000/cancel',
    }),
    i18n,
  );

  const signed = (event: Record<string, unknown>) => {
    const payload = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', webhookSecret)
      .update(`${timestamp}.${payload}`)
      .digest('hex');

    return {
      rawBody: Buffer.from(payload),
      headers: {
        'stripe-signature': `t=${timestamp},v1=${signature}`,
      },
    };
  };

  it('confirms a paid checkout session and converts a zero-decimal currency', () => {
    const event = {
      id: 'evt_1',
      type: 'checkout.session.completed',
      created: 1733400000,
      data: {
        object: {
          id: 'cs_test_1',
          payment_intent: 'pi_1',
          payment_status: 'paid',
          amount_total: 150000,
          currency: 'vnd',
        },
      },
    };

    const { rawBody, headers } = signed(event);
    const result = provider.verifyWebhook(rawBody, headers);

    expect(result.status).toBe('SUCCESS');
    expect(result.providerReference).toBe('cs_test_1');
    expect(result.transactionReference).toBe('pi_1');
    expect(result.amount).toBe('150000.00');
    expect(result.currency).toBe('VND');
  });

  it('treats an expired checkout session as a failed payment', () => {
    const event = {
      id: 'evt_2',
      type: 'checkout.session.expired',
      data: {
        object: {
          id: 'cs_test_2',
          payment_status: 'unpaid',
          amount_total: 150000,
          currency: 'vnd',
        },
      },
    };

    const { rawBody, headers } = signed(event);
    const result = provider.verifyWebhook(rawBody, headers);

    expect(result.status).toBe('FAILED');
    expect(result.failureReason).toBe('checkout.session.expired');
  });

  it('ignores an unrelated event type', () => {
    const event = {
      id: 'evt_3',
      type: 'customer.created',
      data: { object: { id: 'cus_1' } },
    };

    const { rawBody, headers } = signed(event);
    const result = provider.verifyWebhook(rawBody, headers);

    expect(result.status).toBe('IGNORED');
  });

  it('rejects a tampered signature', () => {
    const event = {
      id: 'evt_4',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_4',
          payment_status: 'paid',
          amount_total: 100,
          currency: 'usd',
        },
      },
    };

    const { rawBody } = signed(event);
    const timestamp = Math.floor(Date.now() / 1000);

    expect(() =>
      provider.verifyWebhook(rawBody, {
        'stripe-signature': `t=${timestamp},v1=deadbeef`,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects a webhook without a signature header', () => {
    const event = {
      id: 'evt_6',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_test_6', payment_status: 'paid' } },
    };

    expect(() =>
      provider.verifyWebhook(Buffer.from(JSON.stringify(event)), {}),
    ).toThrow(BadRequestException);
  });

  it('rejects a signed but malformed payload', () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const raw = 'not-json';
    const signature = createHmac('sha256', webhookSecret)
      .update(`${timestamp}.${raw}`)
      .digest('hex');

    expect(() =>
      provider.verifyWebhook(Buffer.from(raw), {
        'stripe-signature': `t=${timestamp},v1=${signature}`,
      }),
    ).toThrow(BadRequestException);
  });

  it('maps an async payment success and keeps the internal payment id', () => {
    const event = {
      id: 'evt_7',
      type: 'checkout.session.async_payment_succeeded',
      created: 1733400000,
      data: {
        object: {
          id: 'cs_test_7',
          payment_intent: 'pi_7',
          payment_status: 'paid',
          amount_total: 150000,
          currency: 'vnd',
          metadata: { payment_id: 'payment-7', booking_id: 'booking-7' },
        },
      },
    };

    const { rawBody, headers } = signed(event);
    const result = provider.verifyWebhook(rawBody, headers);

    expect(result.status).toBe('SUCCESS');
    expect(result.providerReference).toBe('cs_test_7');
    expect(result.eventId).toBe('evt_7');
    expect(result.internalPaymentId).toBe('payment-7');
    expect(result.paidAt?.getTime()).toBe(1733400000 * 1000);
  });

  it('maps an async payment failure to FAILED', () => {
    const event = {
      id: 'evt_8',
      type: 'checkout.session.async_payment_failed',
      data: {
        object: {
          id: 'cs_test_8',
          payment_status: 'unpaid',
          amount_total: 150000,
          currency: 'vnd',
        },
      },
    };

    const { rawBody, headers } = signed(event);
    const result = provider.verifyWebhook(rawBody, headers);

    expect(result.status).toBe('FAILED');
    expect(result.failureReason).toBe('checkout.session.async_payment_failed');
    expect(result.paidAt).toBeNull();
  });

  it('treats an unpaid completed session as ignored', () => {
    const event = {
      id: 'evt_9',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_9',
          payment_status: 'unpaid',
          amount_total: 150000,
          currency: 'vnd',
        },
      },
    };

    const { rawBody, headers } = signed(event);
    expect(provider.verifyWebhook(rawBody, headers).status).toBe('IGNORED');
  });

  it('rejects a signed event without a Checkout Session id', () => {
    const event = {
      id: 'evt_10',
      type: 'checkout.session.completed',
      data: { object: { payment_status: 'paid' } },
    };

    const { rawBody, headers } = signed(event);

    expect(() => provider.verifyWebhook(rawBody, headers)).toThrow(
      BadRequestException,
    );
  });

  it('rejects an old signature outside the tolerance window', () => {
    const event = {
      id: 'evt_5',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_5',
          payment_status: 'paid',
          amount_total: 100,
          currency: 'usd',
        },
      },
    };

    const payload = JSON.stringify(event);
    const timestamp = Math.floor(Date.now() / 1000) - 3600;
    const signature = createHmac('sha256', webhookSecret)
      .update(`${timestamp}.${payload}`)
      .digest('hex');

    expect(() =>
      provider.verifyWebhook(Buffer.from(payload), {
        'stripe-signature': `t=${timestamp},v1=${signature}`,
      }),
    ).toThrow(BadRequestException);
  });
});
