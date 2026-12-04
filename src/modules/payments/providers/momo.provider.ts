import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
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
  ProviderSession,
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
const REQUEST_TIMEOUT_MS = 15_000;

@Injectable()
export class MomoProvider implements PaymentProvider {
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
    return (
      this.config.get<string>('MOMO_ENDPOINT')?.trim() || DEFAULT_ENDPOINT
    );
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
      throw new BadRequestException(this.i18n.t('errors.payment.providerError'));
    }

    if (!response.ok) {
      this.logger.error(`MoMo create request returned HTTP ${response.status}`);
      throw new BadRequestException(this.i18n.t('errors.payment.providerError'));
    }

    const result = (await response.json()) as MomoRequestBody;

    if (Number(result.resultCode) !== 0) {
      this.logger.warn(`MoMo rejected the request: ${String(result.message)}`);
      throw new BadRequestException(this.i18n.t('errors.payment.providerError'));
    }

    const paymentUrl =
      (typeof result.payUrl === 'string' && result.payUrl) ||
      (typeof result.deeplink === 'string' && result.deeplink) ||
      (typeof result.qrCodeUrl === 'string' && result.qrCodeUrl) ||
      null;

    if (!paymentUrl) {
      throw new BadRequestException(this.i18n.t('errors.payment.providerError'));
    }

    return {
      provider: PaymentMethod.MOMO,
      providerReference: orderId,
      paymentUrl,
    };
  }

  verifyWebhook(
    rawBody: Buffer | string,
  ): VerifiedPaymentResult {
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
