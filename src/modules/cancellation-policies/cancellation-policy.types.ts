/**
 * Immutable copy of the policy that was active when a booking was created.
 * Bookings keep this snapshot forever, so changing the global policy never
 * changes an existing booking's refund calculation.
 */
export interface CancellationPolicyRuleSnapshot {
  hoursBeforeCheckin: number;
  // Decimal string with at most two decimals, e.g. "50.00". Stored as a
  // string so refund arithmetic never depends on floating point.
  refundPercentage: string;
  displayOrder: number;
}

export interface CancellationPolicySnapshot {
  policyId: string;
  name: string;
  description: string | null;
  rules: CancellationPolicyRuleSnapshot[];
}

export interface CancellationPolicyRuleInput {
  hours_before_checkin: number;
  refund_percentage: number | string;
  display_order?: number;
}

export const DEFAULT_HOTEL_CHECK_IN_TIME = '14:00';
