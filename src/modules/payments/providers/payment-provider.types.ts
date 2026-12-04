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
