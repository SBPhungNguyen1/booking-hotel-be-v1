import {
  parseMoneyToMinor,
  formatMoney,
} from '../../common/utils/money.util.js';
import type { CancellationPolicyEntity } from './entities/cancellation-policy.entity.js';
import type {
  CancellationPolicyRuleInput,
  CancellationPolicyRuleSnapshot,
  CancellationPolicySnapshot,
} from './cancellation-policy.types.js';

export type CancellationPolicyRuleError =
  | 'rulesRequired'
  | 'invalidHours'
  | 'invalidPercentage'
  | 'duplicateHours'
  | 'missingZeroHourRule'
  | 'invalidDisplayOrder';

const PERCENTAGE_PATTERN = /^(\d{1,3})(?:\.(\d{1,2}))?$/;

/**
 * Converts a percentage (number or decimal string) to an exact basis-point
 * integer. 100% is 10_000 basis points, so a two-decimal percentage is
 * represented without floating point.
 */
export function percentageToBasisPoints(value: number | string): bigint {
  const text = String(value).trim();
  const match = PERCENTAGE_PATTERN.exec(text);

  if (!match) {
    throw new RangeError(`Invalid refund percentage: ${text}`);
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt(`${match[2] ?? ''}00`.slice(0, 2));
  const basisPoints = whole * 100n + fraction;

  if (basisPoints > 10_000n) {
    throw new RangeError(`Invalid refund percentage: ${text}`);
  }

  return basisPoints;
}

/** Normalizes a percentage to a two-decimal string, e.g. 50 -> "50.00". */
export function normalizePercentage(value: number | string): string {
  const basisPoints = percentageToBasisPoints(value);
  const whole = basisPoints / 100n;
  const fraction = (basisPoints % 100n).toString().padStart(2, '0');

  return `${whole}.${fraction}`;
}

/**
 * Applies a percentage to a money amount using integer arithmetic only. The
 * result is rounded down to the nearest minor unit, so a refund can never
 * exceed the captured amount.
 */
export function applyRefundPercentage(
  amount: string,
  percentage: number | string,
): string {
  const amountMinor = parseMoneyToMinor(amount);
  const basisPoints = percentageToBasisPoints(percentage);

  return formatMoney((amountMinor * basisPoints) / 10_000n);
}

function sortSnapshotRules(
  rules: CancellationPolicyRuleSnapshot[],
): CancellationPolicyRuleSnapshot[] {
  return [...rules].sort(
    (left, right) =>
      left.displayOrder - right.displayOrder ||
      right.hoursBeforeCheckin - left.hoursBeforeCheckin,
  );
}

/**
 * Validates administrator-provided rules. Returns the translation key of the
 * first problem, or null when the rule set is usable.
 */
export function validateCancellationPolicyRules(
  rules: CancellationPolicyRuleInput[],
): CancellationPolicyRuleError | null {
  if (!Array.isArray(rules) || rules.length === 0) {
    return 'rulesRequired';
  }

  const seenHours = new Set<number>();

  for (const rule of rules) {
    if (
      !Number.isInteger(rule.hours_before_checkin) ||
      rule.hours_before_checkin < 0
    ) {
      return 'invalidHours';
    }

    if (seenHours.has(rule.hours_before_checkin)) {
      return 'duplicateHours';
    }

    seenHours.add(rule.hours_before_checkin);

    try {
      percentageToBasisPoints(rule.refund_percentage);
    } catch {
      return 'invalidPercentage';
    }

    if (
      rule.display_order !== undefined &&
      (!Number.isInteger(rule.display_order) || rule.display_order < 0)
    ) {
      return 'invalidDisplayOrder';
    }
  }

  if (!seenHours.has(0)) {
    return 'missingZeroHourRule';
  }

  return null;
}

/** Converts validated DTO rules into the deterministic snapshot shape. */
export function normalizeRuleInputs(
  rules: CancellationPolicyRuleInput[],
): CancellationPolicyRuleSnapshot[] {
  return sortSnapshotRules(
    rules.map((rule, index) => ({
      hoursBeforeCheckin: rule.hours_before_checkin,
      refundPercentage: normalizePercentage(rule.refund_percentage),
      displayOrder: rule.display_order ?? index,
    })),
  );
}

export function buildCancellationPolicySnapshot(
  policy: Pick<CancellationPolicyEntity, 'id' | 'name' | 'description'> & {
    rules: Array<
      Pick<
        CancellationPolicyRuleEntityLike,
        'hours_before_checkin' | 'refund_percentage' | 'display_order'
      >
    >;
  },
): CancellationPolicySnapshot {
  return {
    policyId: policy.id,
    name: policy.name,
    description: policy.description ?? null,
    rules: sortSnapshotRules(
      policy.rules.map((rule) => ({
        hoursBeforeCheckin: rule.hours_before_checkin,
        refundPercentage: normalizePercentage(rule.refund_percentage),
        displayOrder: rule.display_order,
      })),
    ),
  };
}

// Structural shape of the rule columns used by the snapshot builder. Keeping
// it local avoids a value import cycle between the policy and rule entities.
interface CancellationPolicyRuleEntityLike {
  hours_before_checkin: number;
  refund_percentage: string | number;
  display_order: number;
}

/**
 * Returns the percentage of the rule with the greatest threshold that is less
 * than or equal to the remaining hours. A catch-all 0-hour rule is required
 * when a policy is saved, so a non-negative hour count always resolves.
 */
export function resolveRefundPercentage(
  snapshot: CancellationPolicySnapshot,
  hoursBeforeCheckin: number,
): string | null {
  if (!Number.isFinite(hoursBeforeCheckin) || hoursBeforeCheckin < 0) {
    return null;
  }

  const matching = snapshot.rules
    .filter((rule) => rule.hoursBeforeCheckin <= hoursBeforeCheckin)
    .sort(
      (left, right) =>
        right.hoursBeforeCheckin - left.hoursBeforeCheckin ||
        left.displayOrder - right.displayOrder,
    );

  return matching[0]?.refundPercentage ?? null;
}

export function isCancellationPolicySnapshot(
  value: unknown,
): value is CancellationPolicySnapshot {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<CancellationPolicySnapshot>;

  return (
    typeof candidate.policyId === 'string' &&
    typeof candidate.name === 'string' &&
    Array.isArray(candidate.rules) &&
    candidate.rules.every(
      (rule) =>
        typeof rule?.hoursBeforeCheckin === 'number' &&
        typeof rule?.refundPercentage === 'string',
    )
  );
}
