import {
  compareCalendarDates,
  enumerateCalendarDates,
  isValidCalendarDate,
} from './calendar-date.util.js';

// Maximum occupied nights per booking. Matches the booking/inventory range cap.
export const MAX_STAY_NIGHTS = 366;

/**
 * Resolves the occupied nights of a stay. Check-in is inclusive and check-out
 * is exclusive, so 2026-12-10 -> 2026-12-13 yields three nights. Returns an
 * empty array for malformed dates, a non-positive range, or a stay longer than
 * the supported maximum.
 */
export function resolveStayNights(
  checkIn: string,
  checkOut: string,
  maxNights: number = MAX_STAY_NIGHTS,
): string[] {
  if (!isValidCalendarDate(checkIn) || !isValidCalendarDate(checkOut)) {
    return [];
  }

  if (compareCalendarDates(checkIn, checkOut) >= 0) {
    return [];
  }

  const allDates = enumerateCalendarDates(checkIn, checkOut, maxNights + 2);

  if (allDates.length > maxNights + 1) {
    return [];
  }

  return allDates.slice(0, -1);
}
