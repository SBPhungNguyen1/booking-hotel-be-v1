import {
  compareCalendarDates,
  enumerateCalendarDates,
  isValidCalendarDate,
} from './calendar-date.util.js';

describe('calendar date utilities', () => {
  it.each([
    '2026-01-01',
    '2026-12-31',
    '2028-02-29',
    '2000-02-29',
  ])('accepts the real calendar date %s', (date) => {
    expect(isValidCalendarDate(date)).toBe(true);
  });

  it.each([
    '2026-02-29',
    '1900-02-29',
    '2026-02-30',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-1-01',
    '26-01-01',
    '2026-01-01T00:00:00Z',
  ])('rejects the invalid calendar date %s', (date) => {
    expect(isValidCalendarDate(date)).toBe(false);
  });

  it('enumerates an inclusive range across a leap day', () => {
    expect(
      enumerateCalendarDates('2028-02-28', '2028-03-01', 10),
    ).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
  });

  it('enumerates a range across a year boundary', () => {
    expect(
      enumerateCalendarDates('2026-12-31', '2027-01-02', 10),
    ).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('returns an empty list for invalid or inverted ranges', () => {
    expect(enumerateCalendarDates('2026-12-20', '2026-12-10', 10)).toEqual([]);
    expect(enumerateCalendarDates('2026-02-30', '2026-03-01', 10)).toEqual([]);
  });

  it('caps enumeration at the supplied limit', () => {
    const dates = enumerateCalendarDates('2026-01-01', '2027-01-01', 3);

    expect(dates).toHaveLength(3);
  });

  it('compares zero-padded dates in calendar order', () => {
    expect(compareCalendarDates('2026-12-09', '2026-12-10')).toBe(-1);
    expect(compareCalendarDates('2026-12-10', '2026-12-10')).toBe(0);
    expect(compareCalendarDates('2026-12-11', '2026-12-10')).toBe(1);
  });
});
