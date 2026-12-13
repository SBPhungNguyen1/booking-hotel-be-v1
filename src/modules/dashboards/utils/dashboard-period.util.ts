import {
  compareCalendarDates,
  enumerateCalendarDates,
  formatCalendarDate,
  parseCalendarDate,
  todayInTimeZone,
  zonedDateTimeToInstant,
} from '../../../common/utils/calendar-date.util.js';

export const DASHBOARD_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const MAX_DAILY_CHART_DAYS = 366;

export interface ResolvedDashboardPeriod {
  from: string;
  to: string;
  timezone: string;
  /** Inclusive start of the period as an exact UTC instant. */
  start: Date;
  /** Exclusive end of the period as an exact UTC instant. */
  endExclusive: Date;
}

function addCalendarDays(date: string, days: number): string {
  const parts = parseCalendarDate(date);

  if (!parts) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }

  const shifted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + days),
  );

  return formatCalendarDate({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  });
}

/**
 * Resolves the optional dashboard date filters. Both ends are calendar dates
 * in the business timezone and the range is inclusive of `to`.
 *
 * Defaults:
 * - `from` omitted: first day of the current calendar month.
 * - `to` omitted: today in the business timezone.
 *
 * Throws RangeError when `from` is after `to` so callers can return 400.
 */
export function resolveDashboardPeriod(
  from: string | undefined,
  to: string | undefined,
  timezone: string = DASHBOARD_TIME_ZONE,
  now: Date = new Date(),
): ResolvedDashboardPeriod {
  const today = todayInTimeZone(timezone, now);
  const resolvedFrom = from ?? `${today.slice(0, 7)}-01`;
  const resolvedTo = to ?? today;

  if (compareCalendarDates(resolvedFrom, resolvedTo) > 0) {
    throw new RangeError('The dashboard start date is after the end date');
  }

  return {
    from: resolvedFrom,
    to: resolvedTo,
    timezone,
    start: zonedDateTimeToInstant(resolvedFrom, '00:00:00', timezone),
    // `to` is inclusive, so the exclusive bound is midnight after it.
    endExclusive: zonedDateTimeToInstant(
      addCalendarDays(resolvedTo, 1),
      '00:00:00',
      timezone,
    ),
  };
}

// Parses a PostgreSQL numeric aggregate result without floating point. SUM()
// can exceed a single DECIMAL(12,2) row, so this helper has no range limit.
export function aggregateMoneyToMinor(
  value: string | number | null | undefined,
): bigint {
  if (value === null || value === undefined || value === '') {
    return 0n;
  }

  const text = String(value).trim();

  if (!/^-?\d+(?:\.\d+)?$/.test(text)) {
    return 0n;
  }

  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [whole, fraction = ''] = unsigned.split('.');
  const minorFraction = `${fraction}00`.slice(0, 2);
  const minor = BigInt(whole) * 100n + BigInt(minorFraction);

  return negative ? -minor : minor;
}

export function formatAggregateMoney(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;

  return `${negative ? '-' : ''}${absolute / 100n}.${(absolute % 100n)
    .toString()
    .padStart(2, '0')}`;
}

export interface CurrencyAggregateRow {
  currency: string;
  amount: string | number | null;
  count?: string | number | null;
}

export interface CurrencyAmount {
  currency: string;
  amount: string;
}

export interface CurrencyCount {
  currency: string;
  amount: string;
  count: number;
}

function normalizeCurrency(currency: string | null | undefined): string {
  return (currency ?? '').trim().toUpperCase() || 'VND';
}

function toAmountMap(rows: CurrencyAggregateRow[]): Map<string, bigint> {
  const amounts = new Map<string, bigint>();

  for (const row of rows) {
    const currency = normalizeCurrency(row.currency);
    amounts.set(
      currency,
      (amounts.get(currency) ?? 0n) + aggregateMoneyToMinor(row.amount),
    );
  }

  return amounts;
}

function subtractAmounts(
  gross: CurrencyAggregateRow[],
  refunds: CurrencyAggregateRow[],
): Map<string, bigint> {
  const amounts = toAmountMap(gross);

  for (const row of refunds) {
    const currency = normalizeCurrency(row.currency);
    amounts.set(
      currency,
      (amounts.get(currency) ?? 0n) - aggregateMoneyToMinor(row.amount),
    );
  }

  return amounts;
}

function sortCurrencyAmounts(amounts: Map<string, bigint>): CurrencyAmount[] {
  return [...amounts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, amount]) => ({
      currency,
      amount: formatAggregateMoney(amount),
    }));
}

/** Captured payments minus reserved refunds, per currency. */
export function netRevenueByCurrency(
  gross: CurrencyAggregateRow[],
  refunds: CurrencyAggregateRow[],
): CurrencyAmount[] {
  return sortCurrencyAmounts(subtractAmounts(gross, refunds));
}

/** Number of captured payments per currency. */
export function successfulPaymentCounts(
  gross: CurrencyAggregateRow[],
): CurrencyCount[] {
  const counts = new Map<string, bigint>();

  for (const row of gross) {
    const currency = normalizeCurrency(row.currency);
    counts.set(
      currency,
      (counts.get(currency) ?? 0n) + BigInt(Number(row.count ?? 0)),
    );
  }

  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, count]) => ({
      currency,
      amount: formatAggregateMoney(0n),
      count: Number(count),
    }));
}

export interface TimeSeriesRow {
  date: string;
  currency: string;
  amount: string | number | null;
}

export interface TimeSeriesAmounts {
  date: string;
  amounts: CurrencyAmount[];
}

/**
 * Merges gross and refund aggregates into one net time series. Dates are the
 * business calendar dates produced by PostgreSQL `AT TIME ZONE`.
 */
export function netRevenueTimeSeries(
  gross: TimeSeriesRow[],
  refunds: TimeSeriesRow[],
): TimeSeriesAmounts[] {
  const series = new Map<string, Map<string, bigint>>();

  const add = (row: TimeSeriesRow, sign: 1n | -1n): void => {
    const date = String(row.date);
    const currency = normalizeCurrency(row.currency);
    const currencies = series.get(date) ?? new Map<string, bigint>();
    const amount = aggregateMoneyToMinor(row.amount);

    currencies.set(
      currency,
      (currencies.get(currency) ?? 0n) + sign * amount,
    );
    series.set(date, currencies);
  };

  for (const row of gross) {
    add(row, 1n);
  }

  for (const row of refunds) {
    add(row, -1n);
  }

  return [...series.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, currencies]) => ({
      date,
      amounts: sortCurrencyAmounts(currencies),
    }));
}

export interface HotelRevenueRow {
  hotel_id: string;
  currency: string;
  amount: string | number | null;
}

/** Net captured revenue per hotel, with currencies kept separate. */
export function netRevenueByHotel(
  gross: HotelRevenueRow[],
  refunds: HotelRevenueRow[],
): Map<string, CurrencyAmount[]> {
  const amounts = new Map<string, Map<string, bigint>>();

  const add = (row: HotelRevenueRow, sign: 1n | -1n): void => {
    const hotelId = String(row.hotel_id);
    const currency = normalizeCurrency(row.currency);
    const currencies = amounts.get(hotelId) ?? new Map<string, bigint>();

    currencies.set(
      currency,
      (currencies.get(currency) ?? 0n) +
        sign * aggregateMoneyToMinor(row.amount),
    );
    amounts.set(hotelId, currencies);
  };

  for (const row of gross) {
    add(row, 1n);
  }

  for (const row of refunds) {
    add(row, -1n);
  }

  return new Map(
    [...amounts.entries()].map(([hotelId, currencies]) => [
      hotelId,
      sortCurrencyAmounts(currencies),
    ]),
  );
}

export interface AggregateCountRow {
  status?: string | null;
  method?: string | null;
  count: string | number | null;
}

export interface StatusCount {
  status: string;
  count: number;
}

export interface MethodCount {
  method: string;
  count: number;
}

/** Returns every known status, including statuses with zero records. */
export function completeStatusCounts(
  rows: AggregateCountRow[],
  statuses: readonly string[],
): StatusCount[] {
  const counts = new Map(rows.map((row) => [row.status ?? '', Number(row.count ?? 0)]));

  return statuses.map((status) => ({
    status,
    count: counts.get(status) ?? 0,
  }));
}

/** Returns every known payment method, including methods with zero records. */
export function completeMethodCounts(
  rows: AggregateCountRow[],
  methods: readonly string[],
): MethodCount[] {
  const counts = new Map(rows.map((row) => [row.method ?? '', Number(row.count ?? 0)]));

  return methods.map((method) => ({
    method,
    count: counts.get(method) ?? 0,
  }));
}

export interface DailyCountRow {
  date: string;
  count: string | number | null;
}

/**
 * Zero-fills booking counts for every date in the period so a chart can be
 * drawn as a continuous line. Ranges longer than the cap return the grouped
 * rows unchanged instead of a truncated chart.
 */
export function zeroFillDailyCounts(
  from: string,
  to: string,
  rows: DailyCountRow[],
): { date: string; count: number }[] {
  const counts = new Map(
    rows.map((row) => [String(row.date), Number(row.count ?? 0)]),
  );
  const dates = enumerateCalendarDates(from, to, MAX_DAILY_CHART_DAYS);

  if (dates.length === 0 || dates[dates.length - 1] !== to) {
    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, count]) => ({ date, count }));
  }

  return dates.map((date) => ({ date, count: counts.get(date) ?? 0 }));
}
