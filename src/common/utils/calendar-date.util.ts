// Calendar-date helpers for business dates that must never be shifted by the
// process timezone. A business date is always handled as a plain YYYY-MM-DD
// string; JavaScript Date objects are never used to move a date across days.

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }

  return MONTH_DAYS[month - 1];
}

/**
 * Parses a strict YYYY-MM-DD value and rejects impossible calendar dates such
 * as 2026-02-30 or 2026-13-01.
 */
export function parseCalendarDate(value: string): CalendarDateParts | null {
  const match = DATE_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    return null;
  }

  return { year, month, day };
}

export function isValidCalendarDate(value: string): boolean {
  return parseCalendarDate(value) !== null;
}

/**
 * Returns today's calendar date in the given business timezone as a plain
 * YYYY-MM-DD string. Using Intl parts avoids constructing a Date from a date
 * string and therefore avoids any UTC/local day shift.
 */
export function todayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = new Map(
    formatter
      .formatToParts(now)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );

  const year = parts.get('year');
  const month = parts.get('month');
  const day = parts.get('day');

  if (!year || !month || !day) {
    throw new RangeError(`Could not resolve today in timezone ${timeZone}`);
  }

  return `${year}-${month}-${day}`;
}

export function formatCalendarDate(parts: CalendarDateParts): string {
  return [
    String(parts.year).padStart(4, '0'),
    String(parts.month).padStart(2, '0'),
    String(parts.day).padStart(2, '0'),
  ].join('-');
}

function nextCalendarDate(parts: CalendarDateParts): CalendarDateParts {
  if (parts.day < daysInMonth(parts.year, parts.month)) {
    return { ...parts, day: parts.day + 1 };
  }

  if (parts.month < 12) {
    return { year: parts.year, month: parts.month + 1, day: 1 };
  }

  return { year: parts.year + 1, month: 1, day: 1 };
}

// YYYY-MM-DD is zero-padded, so lexicographic order is calendar order.
export function compareCalendarDates(a: string, b: string): number {
  if (a < b) {
    return -1;
  }

  if (a > b) {
    return 1;
  }

  return 0;
}

/**
 * Returns every calendar date from start to end, inclusive. The result is
 * capped at `limit` entries so an accidentally huge range cannot allocate an
 * unbounded array. Invalid dates or start > end return an empty array.
 */
export function enumerateCalendarDates(
  start: string,
  end: string,
  limit: number,
): string[] {
  const startParts = parseCalendarDate(start);
  const endParts = parseCalendarDate(end);

  if (!startParts || !endParts || compareCalendarDates(start, end) > 0) {
    return [];
  }

  const dates: string[] = [];
  let current = startParts;

  while (compareCalendarDates(formatCalendarDate(current), end) <= 0) {
    dates.push(formatCalendarDate(current));

    if (dates.length >= limit) {
      break;
    }

    current = nextCalendarDate(current);
  }

  return dates;
}

const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export interface TimeOfDayParts {
  hour: number;
  minute: number;
  second: number;
}

/**
 * Parses a PostgreSQL `time` value (HH:mm or HH:mm:ss). Returns null for an
 * invalid value so callers can fall back to a hotel default.
 */
export function parseTimeOfDay(value: string): TimeOfDayParts | null {
  const match = TIME_PATTERN.exec(value.trim());

  if (!match) {
    return null;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);

  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }

  return { hour, minute, second };
}

// Milliseconds by which the given timezone differs from UTC at `date`.
// Intl is used instead of the process timezone so the calculation works even
// when the request runs with a different TZ.
function timeZoneOffsetMs(timeZone: string, date: Date): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const values = new Map(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );

  const asUtc = Date.UTC(
    values.get('year')!,
    values.get('month')! - 1,
    values.get('day')!,
    values.get('hour')!,
    values.get('minute')!,
    values.get('second')!,
  );

  // Intl truncates sub-second precision, so compare against a whole second.
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Converts a business calendar date and local time in `timeZone` to the exact
 * UTC instant. The result is refined twice so daylight-saving transitions are
 * handled by the timezone database rather than by a fixed offset.
 */
export function zonedDateTimeToInstant(
  date: string,
  time: string,
  timeZone: string,
): Date {
  const dateParts = parseCalendarDate(date);
  const timeParts = parseTimeOfDay(time);

  if (!dateParts || !timeParts) {
    throw new RangeError(`Invalid date/time: ${date} ${time}`);
  }

  const localAsUtc = Date.UTC(
    dateParts.year,
    dateParts.month - 1,
    dateParts.day,
    timeParts.hour,
    timeParts.minute,
    timeParts.second,
  );

  let instant = localAsUtc - timeZoneOffsetMs(timeZone, new Date(localAsUtc));
  instant = localAsUtc - timeZoneOffsetMs(timeZone, new Date(instant));

  return new Date(instant);
}

/**
 * Hours between now and the hotel check-in instant. A positive value means
 * check-in is still in the future; zero or a negative value means the guest
 * can no longer cancel using time-based policy rules.
 */
export function hoursUntilInstant(
  target: Date,
  now: Date = new Date(),
): number {
  return (target.getTime() - now.getTime()) / 3_600_000;
}
