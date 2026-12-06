// Refund lifecycle, independent from the booking lifecycle. A refund is only
// created from a payment that actually succeeded. CASH refunds stay PENDING
// until an administrator records the manual payout.
export enum RefundStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
}

// Refund states that already reserve (part of) a captured payment. They are
// subtracted before a new cancellation refund is calculated so the same money
// can never be refunded twice.
export const REFUND_RESERVED_STATUSES: readonly RefundStatus[] = [
  RefundStatus.PENDING,
  RefundStatus.PROCESSING,
  RefundStatus.SUCCEEDED,
];
