import { afterEach, describe, expect, it } from 'vitest';

import {
  addDays,
  assertSeedEnvironment,
  isWeekend,
  seedBookingCode,
  seedId,
  stayNights,
} from './seed.utils.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('seed utils', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('derives a stable, unique UUID from a seed key', () => {
    expect(seedId('hotel:h1')).toBe(seedId('hotel:h1'));
    expect(seedId('hotel:h1')).toMatch(UUID_PATTERN);
    expect(seedId('hotel:h1')).not.toBe(seedId('hotel:h2'));
  });

  it('builds booking codes in the production format', () => {
    expect(seedBookingCode('b01')).toMatch(/^BK-[0-9A-F]{16}$/);
    expect(seedBookingCode('b01')).toBe(seedBookingCode('b01'));
  });

  it('moves calendar dates without a timezone shift', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(stayNights('2026-12-20', '2026-12-22')).toEqual([
      '2026-12-20',
      '2026-12-21',
    ]);
    expect(isWeekend('2026-12-18')).toBe(true);
    expect(isWeekend('2026-12-16')).toBe(false);
  });

  it('refuses to seed outside development and test', () => {
    process.env.NODE_ENV = 'production';
    process.env.DB_DATABASE = 'booking-hotel-db-v1';
    expect(() => assertSeedEnvironment()).toThrow(/Refusing to seed/);

    process.env.NODE_ENV = 'development';
    process.env.DB_DATABASE = 'booking-hotel-prod';
    expect(() => assertSeedEnvironment()).toThrow(/looks like production/);

    process.env.DB_DATABASE = 'booking-hotel-db-v1';
    expect(() => assertSeedEnvironment()).not.toThrow();
  });
});
