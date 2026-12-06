import {
  applyRefundPercentage,
  buildCancellationPolicySnapshot,
  isCancellationPolicySnapshot,
  normalizePercentage,
  normalizeRuleInputs,
  percentageToBasisPoints,
  resolveRefundPercentage,
  validateCancellationPolicyRules,
} from './cancellation-policy.util.js';
import type { CancellationPolicySnapshot } from './cancellation-policy.types.js';

describe('cancellation policy utilities', () => {
  describe('percentage helpers', () => {
    it('converts two-decimal percentages to exact basis points', () => {
      expect(percentageToBasisPoints(0)).toBe(0n);
      expect(percentageToBasisPoints('50')).toBe(5000n);
      expect(percentageToBasisPoints('12.34')).toBe(1234n);
      expect(percentageToBasisPoints('100')).toBe(10000n);
    });

    it('rejects percentages above 100 or with too many decimals', () => {
      expect(() => percentageToBasisPoints('100.01')).toThrow(RangeError);
      expect(() => percentageToBasisPoints('12.345')).toThrow(RangeError);
      expect(() => percentageToBasisPoints('abc')).toThrow(RangeError);
    });

    it('normalizes percentages to two decimals', () => {
      expect(normalizePercentage(50)).toBe('50.00');
      expect(normalizePercentage('7.5')).toBe('7.50');
      expect(normalizePercentage('0.05')).toBe('0.05');
    });

    it('applies a percentage without floating point drift and rounds down', () => {
      expect(applyRefundPercentage('100.00', '50')).toBe('50.00');
      expect(applyRefundPercentage('220.00', '33.33')).toBe('73.32');
      expect(applyRefundPercentage('0.01', '50')).toBe('0.00');
      expect(applyRefundPercentage('100.00', '100')).toBe('100.00');
    });
  });

  describe('rule validation', () => {
    const rule = (
      hours: number,
      percentage: number | string = 50,
      displayOrder?: number,
    ) => ({
      hours_before_checkin: hours,
      refund_percentage: percentage,
      display_order: displayOrder,
    });

    it('accepts a rule set with a zero-hour catch-all', () => {
      expect(
        validateCancellationPolicyRules([rule(48), rule(24), rule(0)]),
      ).toBeNull();
    });

    it('rejects an empty rule set', () => {
      expect(validateCancellationPolicyRules([])).toBe('rulesRequired');
    });

    it('rejects invalid or duplicate hours', () => {
      expect(validateCancellationPolicyRules([rule(-1), rule(0)])).toBe(
        'invalidHours',
      );
      expect(validateCancellationPolicyRules([rule(1.5), rule(0)])).toBe(
        'invalidHours',
      );
      expect(
        validateCancellationPolicyRules([rule(24), rule(24), rule(0)]),
      ).toBe('duplicateHours');
    });

    it('rejects invalid percentages and display orders', () => {
      expect(validateCancellationPolicyRules([rule(0, 101)])).toBe(
        'invalidPercentage',
      );
      expect(validateCancellationPolicyRules([rule(0, 'abc')])).toBe(
        'invalidPercentage',
      );
      expect(validateCancellationPolicyRules([rule(0, 50, -1)])).toBe(
        'invalidDisplayOrder',
      );
    });

    it('requires a zero-hour catch-all rule', () => {
      expect(validateCancellationPolicyRules([rule(48), rule(24)])).toBe(
        'missingZeroHourRule',
      );
    });
  });

  describe('snapshot building', () => {
    it('normalizes and orders rules deterministically', () => {
      const snapshot = buildCancellationPolicySnapshot({
        id: 'policy-1',
        name: 'Standard',
        description: null,
        rules: [
          {
            hours_before_checkin: 0,
            refund_percentage: 0,
            display_order: 2,
          },
          {
            hours_before_checkin: 48,
            refund_percentage: 100,
            display_order: 0,
          },
          {
            hours_before_checkin: 24,
            refund_percentage: '50',
            display_order: 1,
          },
        ],
      });

      expect(snapshot).toEqual({
        policyId: 'policy-1',
        name: 'Standard',
        description: null,
        rules: [
          {
            hoursBeforeCheckin: 48,
            refundPercentage: '100.00',
            displayOrder: 0,
          },
          {
            hoursBeforeCheckin: 24,
            refundPercentage: '50.00',
            displayOrder: 1,
          },
          { hoursBeforeCheckin: 0, refundPercentage: '0.00', displayOrder: 2 },
        ],
      });
    });

    it('uses the array position as the default display order', () => {
      expect(
        normalizeRuleInputs([
          { hours_before_checkin: 0, refund_percentage: 0 },
          { hours_before_checkin: 24, refund_percentage: 50 },
        ]),
      ).toEqual([
        { hoursBeforeCheckin: 0, refundPercentage: '0.00', displayOrder: 0 },
        { hoursBeforeCheckin: 24, refundPercentage: '50.00', displayOrder: 1 },
      ]);
    });

    it('recognizes only structurally valid snapshots', () => {
      expect(
        isCancellationPolicySnapshot({
          policyId: 'policy-1',
          name: 'Standard',
          description: null,
          rules: [{ hoursBeforeCheckin: 0, refundPercentage: '0.00' }],
        }),
      ).toBe(true);
      expect(isCancellationPolicySnapshot(null)).toBe(false);
      expect(
        isCancellationPolicySnapshot({ policyId: 'policy-1', rules: [] }),
      ).toBe(false);
      expect(
        isCancellationPolicySnapshot({
          policyId: 'policy-1',
          name: 'Standard',
          rules: [{ hoursBeforeCheckin: '0', refundPercentage: 0 }],
        }),
      ).toBe(false);
    });
  });

  describe('rule resolution', () => {
    const snapshot: CancellationPolicySnapshot = {
      policyId: 'policy-1',
      name: 'Standard',
      description: null,
      rules: [
        { hoursBeforeCheckin: 48, refundPercentage: '100.00', displayOrder: 0 },
        { hoursBeforeCheckin: 24, refundPercentage: '50.00', displayOrder: 1 },
        { hoursBeforeCheckin: 0, refundPercentage: '0.00', displayOrder: 2 },
      ],
    };

    it('picks the greatest threshold that is not above the remaining hours', () => {
      expect(resolveRefundPercentage(snapshot, 72)).toBe('100.00');
      expect(resolveRefundPercentage(snapshot, 48)).toBe('100.00');
      expect(resolveRefundPercentage(snapshot, 47.9)).toBe('50.00');
      expect(resolveRefundPercentage(snapshot, 24)).toBe('50.00');
      expect(resolveRefundPercentage(snapshot, 23.9)).toBe('0.00');
      expect(resolveRefundPercentage(snapshot, 0)).toBe('0.00');
    });

    it('returns null when no rule can be resolved', () => {
      expect(resolveRefundPercentage(snapshot, -1)).toBeNull();
      expect(resolveRefundPercentage(snapshot, Number.NaN)).toBeNull();
      expect(
        resolveRefundPercentage({ ...snapshot, rules: [snapshot.rules[0]] }, 1),
      ).toBeNull();
    });
  });
});
