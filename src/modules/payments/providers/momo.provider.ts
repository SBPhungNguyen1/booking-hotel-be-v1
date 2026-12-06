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
} from './payment-provider.types.js';

interface MomoRequestBody {
  partnerCode?: string;
  orderId?: string;
  requestId?: string;
  amount?: number | string;
  orderInfo?: string;
  orderType?: string;
  transId?: number | string;
  resultCode?: number | string;
  message?: string;
  payType?: string;
  responseTime?: number | string;
  extraData?: string;
  signature?: string;
  [key: string]: unknown;
}

const DEFAULT_ENDPOINT = 'https://test-payment.momo.vn/v2/gateway/api/create';
const DEFAULT_REFUND_ENDPOINT =
  'https://test-payment.momo.vn/v2/gateway/api/refund';
const REQUEST_TIMEOUT_MS = 15_000;

// MoMo result codes that do not prove whether a refund was applied. A request
// with one of these codes must be reconciled through the refund query API
// instead of being retried, because retrying with a new requestId could refund
// twice.
const AMBIGUOUS_REFUND_RESULT_CODES = new Set([99, 1000, 7000, 7002]);

interface MomoRefundResponse {
  partnerCode?: string;
  orderId?: string;
  requestId?: string;
  amount?: number | string;
  transId?: number | string;
  resultCode?: number | string;
  message?: string;
  responseTime?: number | string;
  refundTrans?: Array<{
    orderId?: string;
    amount?: number | string;
    resultCode?: number | string;
    transId?: number | string;
    createdTime?: number | string;
  }>;
  [key: string]: unknown;
}

@Injectable()
export class MomoProvider implements PaymentProvider, RefundPaymentProvider {
  private readonly logger = new Logger(MomoProvider.name);

  readonly method = PaymentMethod.MOMO;

  constructor(
    private readonly config: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  private partnerCode(): string {
    return this.config.get<string>('MOMO_PARTNER_CODE')?.trim() ?? '';
  }

  private accessKey(): string {
    return this.config.get<string>('MOMO_ACCESS_KEY')?.trim() ?? '';
  }

  private secretKey(): string {
    return this.config.get<string>('MOMO_SECRET_KEY')?.trim() ?? '';
  }

  private endpoint(): string {
    return this.config.get<string>('MOMO_ENDPOINT')?.trim() || DEFAULT_ENDPOINT;
  }

  private refundEndpoint(): string {
    const configured = this.config.get<string>('MOMO_REFUND_ENDPOINT')?.trim();

    if (configured) {
      return configured;
    }

    const endpoint = this.endpoint();

    return endpoint.endsWith('/create')
      ? `${endpoint.slice(0, -'/create'.length)}/refund`
      : DEFAULT_REFUND_ENDPOINT;
  }

  private refundQueryEndpoint(): string {
    const configured = this.config
      .get<string>('MOMO_REFUND_QUERY_ENDPOINT')
      ?.trim();

    if (configured) {
      return configured;
    }

    const refundEndpoint = this.refundEndpoint();

    return refundEndpoint.endsWith('/refund')
      ? `${refundEndpoint}/query`
      : `${DEFAULT_REFUND_ENDPOINT}/query`;
  }

  isConfigured(): boolean {
    const enabled = this.config.get<string>('MOMO_ENABLED') === 'true';
    const redirectUrl =
      this.config.get<string>('MOMO_REDIRECT_URL')?.trim() ?? '';
    const ipnUrl = this.config.get<string>('MOMO_IPN_URL')?.trim() ?? '';

    return (
      enabled &&
      this.partnerCode().length > 0 &&
      this.accessKey().length > 0 &&
      this.secretKey().length > 0 &&
      this.endpoint().length > 0 &&
      redirectUrl.length > 0 &&
      ipnUrl.length > 0
    );
  }

  private sign(raw: string): string {
    return createHmac('sha256', this.secretKey()).update(raw).digest('hex');
  }

  private safeEqual(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, 'utf8');
    const rightBuffer = Buffer.from(right, 'utf8');

    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }

    return timingSafeEqual(leftBuffer, rightBuffer);
  }

  // MoMo amounts are whole VND integers. The booking amount is a decimal
  // string, so a fractional amount cannot be represented and is rejected.
  private toMomoAmount(amount: string, currency: string): string {
    if (currency.toUpperCase() !== 'VND') {
      throw new BadRequestException(
        this.i18n.t('errors.payment.currencyNotSupported', {
          args: { currency },
        }),
      );
    }

    const minor = parseMoneyToMinor(amount);

    if (minor % 100n !== 0n) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.amountNotRepresentable'),
      );
    }

    return (minor / 100n).toString();
  }

  private fromMomoAmount(amount: number | string): string {
    if (!/^\d+$/.test(String(amount))) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.amountMismatch'),
      );
    }

    return formatMoney(BigInt(String(amount)) * 100n);
  }

  private buildCreateSignature(fields: {
    accessKey: string;
    amount: string;
    extraData: string;
    ipnUrl: string;
    orderId: string;
    orderInfo: string;
    partnerCode: string;
    redirectUrl: string;
    requestId: string;
    requestType: string;
  }): string {
    return this.sign(
      `accessKey=${fields.accessKey}` +
        `&amount=${fields.amount}` +
        `&extraData=${fields.extraData}` +
        `&ipnUrl=${fields.ipnUrl}` +
        `&orderId=${fields.orderId}` +
        `&orderInfo=${fields.orderInfo}` +
        `&partnerCode=${fields.partnerCode}` +
        `&redirectUrl=${fields.redirectUrl}` +
        `&requestId=${fields.requestId}` +
        `&requestType=${fields.requestType}`,
    );
  }

  private buildCallbackSignature(body: MomoRequestBody): string {
    return this.sign(
      `accessKey=${this.accessKey()}` +
        `&amount=${String(body.amount ?? '')}` +
        `&extraData=${String(body.extraData ?? '')}` +
        `&message=${String(body.message ?? '')}` +
        `&orderId=${String(body.orderId ?? '')}` +
        `&orderInfo=${String(body.orderInfo ?? '')}` +
        `&orderType=${String(body.orderType ?? '')}` +
        `&partnerCode=${String(body.partnerCode ?? '')}` +
        `&payType=${String(body.payType ?? '')}` +
        `&requestId=${String(body.requestId ?? '')}` +
        `&responseTime=${String(body.responseTime ?? '')}` +
        `&resultCode=${String(body.resultCode ?? '')}` +
        `&transId=${String(body.transId ?? '')}`,
    );
  }

  private buildRefundSignature(fields: {
    accessKey: string;
    amount: string;
    description: string;
    orderId: string;
    partnerCode: string;
    requestId: string;
    transId: string;
  }): string {
    return this.sign(
      `accessKey=${fields.accessKey}` +
        `&amount=${fields.amount}` +
        `&description=${fields.description}` +
        `&orderId=${fields.orderId}` +
        `&partnerCode=${fields.partnerCode}` +
        `&requestId=${fields.requestId}` +
        `&transId=${fields.transId}`,
    );
  }

  private buildRefundQuerySignature(fields: {
    accessKey: string;
    orderId: string;
    partnerCode: string;
    requestId: string;
  }): string {
    return this.sign(
      `accessKey=${fields.accessKey}` +
        `&orderId=${fields.orderId}` +
        `&partnerCode=${fields.partnerCode}` +
        `&requestId=${fields.requestId}`,
    );
  }

  // A refund must use an orderId that is different from the original payment,
  // and MoMo disallows special characters. The refund UUID is deterministic
  // and unique, so the derived order id is stable across retries.
  private refundOrderId(refundId: string): string {
    return `rf${refundId.replace(/-/g, '')}`;
  }

  private mapRefundResult(
    response: MomoRefundResponse,
    fallbackProviderRefundId: string | null = null,
  ): ProviderRefundResult {
    const resultCode = Number(response.resultCode);
    const providerRefundId =
      response.transId !== undefined &&
      response.transId !== null &&
      String(response.transId).length > 0
        ? String(response.transId)
        : fallbackProviderRefundId;

    if (resultCode === 0) {
      return {
        status: 'SUCCEEDED',
        providerRefundId,
        failureReason: null,
      };
    }

    if (AMBIGUOUS_REFUND_RESULT_CODES.has(resultCode)) {
      return {
        status: 'PROCESSING',
        providerRefundId,
        failureReason: null,
      };
    }

    return {
      status: 'FAILED',
      providerRefundId,
      failureReason: `MoMo resultCode ${String(response.resultCode)}: ${String(
        response.message ?? '',
      )}`.slice(0, 500),
    };
  }

  async refund(context: ProviderRefundContext): Promise<ProviderRefundResult> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    // MoMo requires the transId of the original successful payment. Without
    // it no refund can be issued; inventing a value would fake a provider
    // success, so the operation fails definitively.
    if (
      !context.transactionReference ||
      !/^\d+$/.test(context.transactionReference)
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.refund.missingTransactionReference', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    const amount = this.toMomoAmount(context.amount, context.currency);
    const orderId = this.refundOrderId(context.refundId);
    const requestId = context.idempotencyKey;
    const description = (context.reason ?? '').slice(0, 500);
    const partnerCode = this.partnerCode();
    const transId = context.transactionReference;

    const signature = this.buildRefundSignature({
      accessKey: this.accessKey(),
      amount,
      description,
      orderId,
      partnerCode,
      requestId,
      transId,
    });

    const payload = {
      partnerCode,
      orderId,
      requestId,
      amount,
      transId,
      lang: 'vi',
      description,
      signature,
    };

    let response: Response;

    try {
      response = await fetch(this.refundEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `MoMo refund request failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      // The request may have reached MoMo. Keep the refund PROCESSING and
      // reconcile it with the refund query API.
      throw error;
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.error(
        `MoMo refund request returned HTTP ${response.status}: ${text.slice(0, 500)}`,
      );

      // Duplicate requestId is rejected with 422/40 or 7000. It is not proof
      // of a failure: the original request may have succeeded.
      let parsed: MomoRefundResponse | null = null;

      try {
        parsed = JSON.parse(text) as MomoRefundResponse;
      } catch {
        parsed = null;
      }

      if (
        response.status >= 500 ||
        (parsed && Number(parsed.resultCode) === 7000)
      ) {
        throw new Error(
          `MoMo refund request failed with HTTP ${response.status}`,
        );
      }

      throw new BadRequestException(
        this.i18n.t('errors.refund.providerRejected', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    return this.mapRefundResult((await response.json()) as MomoRefundResponse);
  }

  async queryRefund(
    context: ProviderRefundContext,
  ): Promise<ProviderRefundResult> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    const orderId = this.refundOrderId(context.refundId);
    const requestId = `query:${context.idempotencyKey}`;
    const partnerCode = this.partnerCode();
    const signature = this.buildRefundQuerySignature({
      accessKey: this.accessKey(),
      orderId,
      partnerCode,
      requestId,
    });

    const response = await fetch(this.refundQueryEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        partnerCode,
        orderId,
        requestId,
        lang: 'vi',
        signature,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      this.logger.error(`MoMo refund query returned HTTP ${response.status}`);
      throw new Error(`MoMo refund query failed with HTTP ${response.status}`);
    }

    const result = (await response.json()) as MomoRefundResponse;
    const matching = result.refundTrans?.find(
      (entry) => entry.orderId === orderId,
    );

    if (!matching) {
      return {
        status: 'PROCESSING',
        providerRefundId: context.providerRefundId,
        failureReason: null,
      };
    }

    return this.mapRefundResult(
      {
        ...result,
        resultCode: matching.resultCode,
        message: result.message,
        transId: matching.transId,
      },
      context.providerRefundId,
    );
  }

  async createSession(
    context: ProviderPaymentContext,
  ): Promise<ProviderSession> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    const amount = this.toMomoAmount(context.amount, context.currency);
    const orderId = context.paymentId;
    const requestId = context.paymentId;
    const orderInfo = `Booking ${context.bookingCode}`;
    const redirectUrl =
      this.config.get<string>('MOMO_REDIRECT_URL')?.trim() ?? '';
    const ipnUrl = this.config.get<string>('MOMO_IPN_URL')?.trim() ?? '';

    if (!redirectUrl || !ipnUrl) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerNotConfigured', {
          args: { provider: 'MOMO' },
        }),
      );
    }

    const extraData = '';
    const requestType = 'captureWallet';
    const partnerCode = this.partnerCode();

    const signature = this.buildCreateSignature({
      accessKey: this.accessKey(),
      amount,
      extraData,
      ipnUrl,
      orderId,
      orderInfo,
      partnerCode,
      redirectUrl,
      requestId,
      requestType,
    });

    const payload = {
      partnerCode,
      requestId,
      amount,
      orderId,
      orderInfo,
      redirectUrl,
      ipnUrl,
      requestType,
      extraData,
      lang: 'vi',
      signature,
    };

    let response: Response;

    try {
      response = await fetch(this.endpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(
        `MoMo create request failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    if (!response.ok) {
      this.logger.error(`MoMo create request returned HTTP ${response.status}`);
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    const result = (await response.json()) as MomoRequestBody;

    if (Number(result.resultCode) !== 0) {
      this.logger.warn(`MoMo rejected the request: ${String(result.message)}`);
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    const paymentUrl =
      (typeof result.payUrl === 'string' && result.payUrl) ||
      (typeof result.deeplink === 'string' && result.deeplink) ||
      (typeof result.qrCodeUrl === 'string' && result.qrCodeUrl) ||
      null;

    if (!paymentUrl) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.providerError'),
      );
    }

    return {
      provider: PaymentMethod.MOMO,
      providerReference: orderId,
      paymentUrl,
    };
  }

  verifyWebhook(rawBody: Buffer | string): VerifiedPaymentResult {
    let body: MomoRequestBody;

    try {
      const text = rawBody.toString();
      body = JSON.parse(text) as MomoRequestBody;
    } catch {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    if (
      !body.signature ||
      !body.orderId ||
      body.amount === undefined ||
      body.partnerCode !== this.partnerCode()
    ) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const expected = this.buildCallbackSignature(body);

    if (!this.safeEqual(expected, body.signature.toLowerCase())) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidSignature'),
      );
    }

    if (!body.transId || Number(body.transId) <= 0) {
      throw new BadRequestException(
        this.i18n.t('errors.payment.invalidCallback'),
      );
    }

    const success = Number(body.resultCode) === 0;

    return {
      providerReference: body.orderId,
      transactionReference: success ? String(body.transId) : null,
      amount: this.fromMomoAmount(body.amount),
      currency: 'VND',
      status: success ? 'SUCCESS' : 'FAILED',
      paidAt: success ? new Date() : null,
      failureReason: success
        ? null
        : `MoMo resultCode ${String(body.resultCode)}`,
    };
  }
}
