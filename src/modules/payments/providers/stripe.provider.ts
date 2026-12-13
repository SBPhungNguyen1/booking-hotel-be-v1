import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nService } from '@nestjs/i18n';
import { createHmac, timingSafeEqual } from 'node:crypto';

import { PaymentMethod } from '../../../common/enums/payment.enum.js';
import {
  formatMoney,
  parseMoneyToMinor,
} from '../../../common/utils/money.util.js';
import type {
  PaymentProvider,
  ProviderPaymentContext,
  ProviderRefundContext,
  ProviderRefundResult,
  ProviderSession,
  RefundPaymentProvider,
  VerifiedPaymentResult,
  VerifiedRefundResult,
} from './payment-provider.types.js';

// Currencies Stripe treats as having no minor unit. VND is the project's
// default currency, so this conversion must be exact.
const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

const STRIPE_API = 'https://api.stripe.com/v1/checkout/sessions';
const STRIPE_REFUNDS_API = 'https://api.stripe.com/v1/refunds';
const REQUEST_TIMEOUT_MS = 15_000;
const SIGNATURE_TOLERANCE_SECONDS = 300;

interface StripeSession {
  id: string;
  url?: string | null;
  payment_intent?: string | null;
  payment_status?: string;
  amount_total?: number | null;
  currency?: string | null;
  metadata?: Record<string, string> | null;
}

interface StripeRefund {
  id: string;
  status?: string;
  amount?: number | null;
  currency?: string | null;
  failure_reason?: string | null;
  metadata?: Record<string, string> | null;
}

interface StripeEvent {
  id: string;
  type: string;
  created?: number;
  data?: { object?: StripeSession & StripeRefund };
}

@Injectable()
export class StripeProvider implements PaymentProvider, RefundPaymentProvider {
  private readonly logger = new Logger(StripeProvider.name);

  readonly method = PaymentMethod.STRIPE;

  constructor(
    private readonly config: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  private secretKey(): string {
    return this.config.get<string>('STRIPE_SECRET_KEY')?.trim() ?? '';
  }

  private webhookSecret(): string {
    return this.config.get<string>('STRIPE_WEBHOOK_SECRET')?.trim() ?? '';
  }

  isConfigured(): boolean {
    return (
      this.config.get<string>('STRIPE_ENABLED') === 'true' &&
      this.secretKey().length > 0 &&
      this.webhookSecret().length > 0
    );
  }

  private toStripeMinor(amount: string, currency: string): number {
    const minor = parseMoneyToMinor(amount);
    const upper = currency.toUpperCase();

    if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
      if (minor % 100n !== 0n) {
        throw new BadRequestException(
          this.i18n.t('errors.payment.amountNotRepresentable'),
        );
      }

      return Number(minor / 100n);
    }

    return Number(minor);
  }

  private fromStripeMinor(amount: number, currency: string): string {
    const upper = (currency ?? '').toUpperCase();

    if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
      return formatMoney(BigInt(amount) * 100n);
    }

    return formatMoney(BigInt(amount));
  }

  private buildForm(
    context: ProviderPaymentContext,
    amountMinor: number,
    currency: string,
  ): URLSearchParams {
    const successUrl = this.config.get<string>('STRIPE_SUCCESS_URL');
    const cancelUrl = this.config.get<string>('STRIPE_CANCEL_URL');

    if (!successUrl || !cancelUrl) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'STRIPE' },
        }),
      );
    }

    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set(
      'success_url',
      `${successUrl}${successUrl.includes('?') ? '&' : '?'}session_id={CHECKOUT_SESSION_ID}`,
    );
    form.set('cancel_url', cancelUrl);
    form.set('client_reference_id', context.bookingId);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', currency.toLowerCase());
    form.set('line_items[0][price_data][unit_amount]', String(amountMinor));
    form.set(
      'line_items[0][price_data][product_data][name]',
      `Booking ${context.bookingCode}`,
    );
    form.set('metadata[payment_id]', context.paymentId);
    form.set('metadata[booking_id]', context.bookingId);

    return form;
  }

  async createSession(
    context: ProviderPaymentContext,
  ): Promise<ProviderSession> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'STRIPE' },
        }),
      );
    }

    const configuredCurrency = this.config
      .get<string>('STRIPE_CURRENCY')
      ?.trim()
      .toUpperCase();

    if (
      configuredCurrency &&
      configuredCurrency !== context.currency.toUpperCase()
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.currencyNotSupported', {
          args: { currency: context.currency },
        }),
      );
    }

    const amountMinor = this.toStripeMinor(context.amount, context.currency);
    const body = this.buildForm(context, amountMinor, context.currency);

    let response: Response;

    try {
      response = await fetch(STRIPE_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey()}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          'Idempotency-Key': context.paymentId,
        },
        body: body.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `Stripe Checkout request failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    if (!response.ok) {
      this.logger.error(
        `Stripe Checkout request returned HTTP ${response.status}`,
      );
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    const session = (await response.json()) as StripeSession;

    if (!session.id || !session.url) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    return {
      provider: PaymentMethod.STRIPE,
      providerReference: session.id,
      paymentUrl: session.url,
    };
  }

  private mapRefundStatus(
    refund: StripeRefund,
    eventType?: string,
  ): ProviderRefundResult {
    const status = (refund.status ?? '').toLowerCase();

    if (
      eventType === 'refund.failed' ||
      status === 'failed' ||
      status === 'canceled'
    ) {
      return {
        status: 'FAILED',
        providerRefundId: refund.id,
        failureReason:
          refund.failure_reason ??
          (eventType
            ? `${eventType} (${status || 'failed'})`
            : `Stripe refund status ${status || 'failed'}`),
      };
    }

    if (status === 'succeeded') {
      return {
        status: 'SUCCEEDED',
        providerRefundId: refund.id,
        failureReason: null,
      };
    }

    // pending / requires_action, and any status this build does not know yet,
    // stay PROCESSING and are reconciled through the refund query API or a
    // later webhook. Persisting an assumed success would be unsafe.
    return {
      status: 'PROCESSING',
      providerRefundId: refund.id,
      failureReason: null,
    };
  }

  async refund(context: ProviderRefundContext): Promise<ProviderRefundResult> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'STRIPE' },
        }),
      );
    }

    if (!context.transactionReference) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.missingTransactionReference', {
          args: { provider: 'STRIPE' },
        }),
      );
    }

    const amountMinor = this.toStripeMinor(context.amount, context.currency);
    const form = new URLSearchParams();
    form.set('payment_intent', context.transactionReference);
    form.set('amount', String(amountMinor));
    form.set('metadata[refund_id]', context.refundId);
    form.set('metadata[payment_id]', context.paymentId);

    if (context.reason) {
      form.set('metadata[reason]', context.reason.slice(0, 500));
    }

    let response: Response;

    try {
      response = await fetch(STRIPE_REFUNDS_API, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey()}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          // The key is stable for the refund lifetime, so a retry can never
          // create a second refund at Stripe.
          'Idempotency-Key': context.idempotencyKey,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `Stripe refund request failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      // Network failure/timeout is ambiguous: Stripe may have created the
      // refund. The caller keeps the refund PROCESSING and reconciles it.
      throw error;
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      this.logger.error(
        `Stripe refund request returned HTTP ${response.status}: ${body.slice(0, 500)}`,
      );

      if (response.status >= 500) {
        throw new Error(
          `Stripe refund request failed with HTTP ${response.status}`,
        );
      }

      throw new BadRequestException(
        this.i18n.t('errors.refund.providerRejected', {
          args: { provider: 'STRIPE' },
        }),
      );
    }

    return this.mapRefundStatus((await response.json()) as StripeRefund);
  }

  async queryRefund(
    context: ProviderRefundContext,
  ): Promise<ProviderRefundResult> {
    if (!context.providerRefundId) {
      return {
        status: 'PROCESSING',
        providerRefundId: null,
        failureReason: null,
      };
    }

    const response = await fetch(
      `${STRIPE_REFUNDS_API}/${encodeURIComponent(context.providerRefundId)}`,
      {
        headers: { Authorization: `Bearer ${this.secretKey()}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      this.logger.error(`Stripe refund query returned HTTP ${response.status}`);
      throw new Error(
        `Stripe refund query failed with HTTP ${response.status}`,
      );
    }

    return this.mapRefundStatus((await response.json()) as StripeRefund);
  }

  verifyRefundWebhook(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedRefundResult | null {
    this.verifySignature(rawBody, this.signatureHeader(headers));

    let event: StripeEvent;

    try {
      event = JSON.parse(rawBody.toString()) as StripeEvent;
    } catch {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    if (!event.type?.startsWith('refund.')) {
      return null;
    }

    const refund = event.data?.object;

    if (!refund?.id || refund.amount === null || refund.amount === undefined) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const currency = (refund.currency ?? '').toUpperCase();
    const mapped = this.mapRefundStatus(refund, event.type);

    return {
      providerRefundId: refund.id,
      refundId: refund.metadata?.refund_id ?? null,
      status: mapped.status,
      amount: this.fromStripeMinor(refund.amount, currency),
      currency,
      failureReason: mapped.failureReason,
    };
  }

  private signatureHeader(
    headers: Record<string, string | string[] | undefined>,
  ): string {
    const value = headers['stripe-signature'];
    const signature = Array.isArray(value) ? value[0] : value;

    if (!signature) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidSignature'),
      );
    }

    return signature;
  }

  // Stripe signs `<timestamp>.<raw body>` with the endpoint secret. Every
  // v1 signature is checked so a rotated secret still verifies.
  private verifySignature(rawBody: Buffer | string, header: string): void {
    const parts = header
      .split(',')
      .reduce<Record<string, string[]>>((carry, part) => {
        const [key, value] = part.split('=');

        if (key && value) {
          carry[key] = [...(carry[key] ?? []), value];
        }

        return carry;
      }, {});

    const timestamp = parts.t?.[0];
    const signatures = parts.v1 ?? [];

    if (!timestamp || signatures.length === 0) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidSignature'),
      );
    }

    const timestampSeconds = Number(timestamp);
    const nowSeconds = Math.floor(Date.now() / 1000);

    if (
      !Number.isFinite(timestampSeconds) ||
      Math.abs(nowSeconds - timestampSeconds) > SIGNATURE_TOLERANCE_SECONDS
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidSignature'),
      );
    }

    const payload = `${timestamp}.${rawBody.toString()}`;
    const expected = createHmac('sha256', this.webhookSecret())
      .update(payload)
      .digest('hex');

    const expectedBuffer = Buffer.from(expected, 'utf8');
    const matches = signatures.some((candidate) => {
      const candidateBuffer = Buffer.from(candidate, 'utf8');

      return (
        candidateBuffer.length === expectedBuffer.length &&
        timingSafeEqual(candidateBuffer, expectedBuffer)
      );
    });

    if (!matches) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidSignature'),
      );
    }
  }

  verifyWebhook(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedPaymentResult {
    this.verifySignature(rawBody, this.signatureHeader(headers));

    let event: StripeEvent;

    try {
      event = JSON.parse(rawBody.toString()) as StripeEvent;
    } catch {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const session = event.data?.object;

    if (!session?.id) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const successEvents = [
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
    ];
    const failureEvents = [
      'checkout.session.expired',
      'checkout.session.async_payment_failed',
    ];
    const isSuccessEvent =
      successEvents.includes(event.type) && session.payment_status === 'paid';
    const isFailureEvent = failureEvents.includes(event.type);

    if (!isSuccessEvent && !isFailureEvent) {
      return {
        providerReference: session.id,
        transactionReference: null,
        amount: '0.00',
        currency: (session.currency ?? 'XXX').toUpperCase(),
        status: 'IGNORED',
        paidAt: null,
        failureReason: null,
        eventId: event.id ?? null,
        internalPaymentId: session.metadata?.payment_id ?? null,
      };
    }

    if (session.amount_total === null || session.amount_total === undefined) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const currency = (session.currency ?? '').toUpperCase();
    const amount = this.fromStripeMinor(session.amount_total, currency);

    return {
      providerReference: session.id,
      transactionReference:
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : null,
      amount,
      currency,
      status: isSuccessEvent ? 'SUCCESS' : 'FAILED',
      paidAt: isSuccessEvent
        ? new Date((event.created ?? Math.floor(Date.now() / 1000)) * 1000)
        : null,
      failureReason: isFailureEvent ? event.type : null,
      eventId: event.id ?? null,
      internalPaymentId: session.metadata?.payment_id ?? null,
    };
  }
}
