import type { PaymentMethod } from '../../../common/enums/payment.enum.js';

export interface ProviderPaymentContext {
  paymentId: string;
  bookingId: string;
  bookingCode: string;
  amount: string;
  currency: string;
  description: string;
}

export interface ProviderSession {
  provider: PaymentMethod;
  providerReference: string | null;
  paymentUrl: string | null;
}

// IGNORED means the provider accepted the call but the event does not
// affect payment state (for example an unrelated Stripe event type).
export type VerifiedPaymentStatus = 'SUCCESS' | 'FAILED' | 'IGNORED';

export interface VerifiedPaymentResult {
  providerReference: string;
  transactionReference: string | null;
  amount: string;
  currency: string;
  status: VerifiedPaymentStatus;
  paidAt: Date | null;
  failureReason: string | null;
  // Provider event identifier, used only for audit logging. Never trusted for
  // matching a payment.
  eventId?: string | null;
  // Our own payment id, read from the provider metadata the application wrote
  // when it created the session. It is only a fallback when the stored
  // provider reference is missing, and it is taken from a verified payload.
  internalPaymentId?: string | null;
}

export interface ProviderRefundContext {
  refundId: string;
  // Stable for the lifetime of the refund. It is the provider idempotency key
  // and must never be regenerated for a retry.
  idempotencyKey: string;
  paymentId: string;
  providerReference: string | null;
  // The original capture reference. MoMo needs its transId and Stripe its
  // PaymentIntent id here.
  transactionReference: string | null;
  // Set once the provider returned a refund identifier. Needed to reconcile an
  // ambiguous refund through the provider query API.
  providerRefundId: string | null;
  amount: string;
  currency: string;
  reason: string | null;
}

export type ProviderRefundStatus = 'SUCCEEDED' | 'FAILED' | 'PROCESSING';

export interface ProviderRefundResult {
  status: ProviderRefundStatus;
  providerRefundId: string | null;
  failureReason: string | null;
}

export interface VerifiedRefundResult {
  // Provider-side refund identifier (Stripe re_...).
  providerRefundId: string;
  // Our refund id carried in the provider metadata, when present.
  refundId: string | null;
  status: ProviderRefundStatus;
  amount: string;
  currency: string;
  failureReason: string | null;
}

/**
 * Online providers expose refund operations in addition to the payment
 * operations. CASH never implements them: its refunds are recorded manually by
 * an administrator.
 */
export interface RefundPaymentProvider extends PaymentProvider {
  refund(context: ProviderRefundContext): Promise<ProviderRefundResult>;
  queryRefund?(context: ProviderRefundContext): Promise<ProviderRefundResult>;
  verifyRefundWebhook?(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedRefundResult | null;
}

export function isRefundPaymentProvider(
  provider: PaymentProvider,
): provider is RefundPaymentProvider {
  return typeof (provider as RefundPaymentProvider).refund === 'function';
}

/**
 * Online providers expose the same two operations so booking logic never
 * depends on a specific gateway. CASH does not implement an external session;
 * its collection is recorded by an authorised Partner or Admin instead.
 */
export interface PaymentProvider {
  readonly method: PaymentMethod;
  isConfigured(): boolean;
  createSession(context: ProviderPaymentContext): Promise<ProviderSession>;
  verifyWebhook(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedPaymentResult;
}
