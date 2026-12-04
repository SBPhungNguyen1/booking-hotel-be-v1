// Decimal-safe money helpers. Every amount is handled as a string matching the
// project's DECIMAL(12,2) representation and converted to integer minor units
// (hundredths) before any arithmetic. JavaScript floating point is never used.

const MONEY_PATTERN = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/;

// DECIMAL(12,2) holds at most 10 integer digits and 2 decimals.
export const MAX_MONEY_MINOR = 999999999999n;

export function isMoney(value: unknown): value is string {
  return typeof value === 'string' && MONEY_PATTERN.test(value);
}

export function parseMoneyToMinor(value: string): bigint {
  if (!isMoney(value)) {
    throw new RangeError(`Invalid money value: ${String(value)}`);
  }

  const [whole, fraction = ''] = value.split('.');
  const minorFraction = `${fraction}00`.slice(0, 2);

  return BigInt(whole) * 100n + BigInt(minorFraction);
}

export function formatMoney(minor: bigint): string {
  if (minor < 0n || minor > MAX_MONEY_MINOR) {
    throw new RangeError('Money amount is outside the DECIMAL(12,2) range');
  }

  const whole = minor / 100n;
  const fraction = (minor % 100n).toString().padStart(2, '0');

  return `${whole}.${fraction}`;
}

export function normalizeMoney(value: string): string {
  return formatMoney(parseMoneyToMinor(value));
}

export function moneyEquals(left: string, right: string): boolean {
  return parseMoneyToMinor(left) === parseMoneyToMinor(right);
}

export function multiplyMoney(unitPrice: string, quantity: number): string {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new RangeError('Money quantity must be a positive integer');
  }

  return formatMoney(parseMoneyToMinor(unitPrice) * BigInt(quantity));
}

export function addMoney(values: string[]): string {
  return formatMoney(
    values.reduce((total, value) => total + parseMoneyToMinor(value), 0n),
  );
}

export function subtractMoney(minuend: string, subtrahend: string): string {
  return formatMoney(
    parseMoneyToMinor(minuend) - parseMoneyToMinor(subtrahend),
  );
}
