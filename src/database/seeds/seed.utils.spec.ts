import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  addDays,
  assertSeedEnvironment,
  isWeekend,
  resolveSeedCredential,
  resolveSeedCredentials,
  seedBookingCode,
  seedId,
  stayNights,
} from './seed.utils.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('seed utils', () => {
  const originalEnv = { ...process.env };

  const LOCAL_DB_ENV_VARS = [
    'DB_HOST',
    'DB_PORT',
    'DB_USERNAME',
    'DB_PASSWORD',
    'DB_DATABASE',
  ] as const;

  const clearDatabaseEnv = () => {
    delete process.env.DATABASE_URL;

    for (const name of LOCAL_DB_ENV_VARS) {
      delete process.env[name];
    }
  };

  const useLocalConfig = (database?: string) => {
    clearDatabaseEnv();
    process.env.NODE_ENV = 'development';
    process.env.DB_HOST = 'localhost';
    process.env.DB_PORT = '5432';
    process.env.DB_USERNAME = 'postgres';
    process.env.DB_PASSWORD = 'postgres';

    if (database !== undefined) {
      process.env.DB_DATABASE = database;
    }
  };

  const useSupabaseConfig = (databaseUrl?: string) => {
    clearDatabaseEnv();
    process.env.NODE_ENV = 'test';

    if (databaseUrl !== undefined) {
      process.env.DATABASE_URL = databaseUrl;
    }
  };

  beforeEach(() => {
    clearDatabaseEnv();
    delete process.env.NODE_ENV;
  });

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
    useLocalConfig('booking-hotel-db-v1');
    process.env.NODE_ENV = 'production';
    expect(() => assertSeedEnvironment()).toThrow(/NODE_ENV is "production"/);

    useLocalConfig('booking-hotel-db-v1');
    delete process.env.NODE_ENV;
    expect(() => assertSeedEnvironment()).toThrow(/NODE_ENV is "unset"/);
  });

  it('allows seeding with a valid local (OP-1) database name', () => {
    useLocalConfig('booking-hotel-db-v1');
    expect(() => assertSeedEnvironment()).not.toThrow();
  });

  it('refuses local (OP-1) seeding when the database name looks like production', () => {
    useLocalConfig('booking-hotel-prod');
    expect(() => assertSeedEnvironment()).toThrow(/looks like production/);
    expect(() => assertSeedEnvironment()).toThrow(/booking-hotel-prod/);
  });

  it('refuses local (OP-1) seeding when DB_DATABASE is missing', () => {
    useLocalConfig();
    expect(() => assertSeedEnvironment()).toThrow(/DB_DATABASE is not set\./);
  });

  it('allows seeding with a valid Supabase (OP-2) DATABASE_URL', () => {
    useSupabaseConfig(
      'postgresql://postgres:password@db.example.test:5432/booking-hotel-db-v1',
    );
    expect(() => assertSeedEnvironment()).not.toThrow();
  });

  it('refuses Supabase (OP-2) seeding when the DATABASE_URL database name looks like production', () => {
    useSupabaseConfig(
      'postgresql://postgres:password@db.example.test:5432/booking-hotel-prod',
    );
    expect(() => assertSeedEnvironment()).toThrow(/looks like production/);
    expect(() => assertSeedEnvironment()).toThrow(/booking-hotel-prod/);
  });

  it('refuses Supabase (OP-2) seeding when DATABASE_URL is missing or invalid', () => {
    useSupabaseConfig();
    expect(() => assertSeedEnvironment()).toThrow(/DATABASE_URL is not set\./);

    useSupabaseConfig('not-a-valid-url');
    expect(() => assertSeedEnvironment()).toThrow(/DATABASE_URL is invalid\./);

    useSupabaseConfig('postgresql://postgres:password@db.example.test:5432/');
    expect(() => assertSeedEnvironment()).toThrow(/could not be determined/);
  });

  it('does not fall back to the local (OP-1) configuration when DATABASE_URL is selected', () => {
    useSupabaseConfig('not-a-valid-url');
    process.env.DB_DATABASE = 'booking-hotel-db-v1';
    expect(() => assertSeedEnvironment()).toThrow(/DATABASE_URL is invalid\./);

    useSupabaseConfig(
      'postgresql://postgres:password@db.example.test:5432/booking-hotel-prod',
    );
    process.env.DB_DATABASE = 'booking-hotel-db-v1';
    expect(() => assertSeedEnvironment()).toThrow(/looks like production/);
  });

  it('resolves seed credentials from env and reports missing variable names only', () => {
    const specs = [
      {
        key: 'partner2',
        emailEnv: 'SEED_PARTNER_2_EMAIL',
        passwordEnv: 'SEED_PARTNER_2_PASSWORD',
      },
      {
        key: 'customer6',
        emailEnv: 'SEED_CUSTOMER_6_EMAIL',
        passwordEnv: 'SEED_CUSTOMER_6_PASSWORD',
      },
    ];

    expect(resolveSeedCredential({}, specs[0])).toBeNull();
    expect(
      resolveSeedCredential({ SEED_PARTNER_2_EMAIL: '  ' }, specs[0]),
    ).toBeNull();

    let message = '';
    try {
      resolveSeedCredentials(
        { SEED_PARTNER_2_EMAIL: 'partner2@example.test' },
        specs,
      );
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('SEED_PARTNER_2_PASSWORD');
    expect(message).toContain('SEED_CUSTOMER_6_EMAIL');
    expect(message).toContain('SEED_CUSTOMER_6_PASSWORD');
    expect(message).not.toContain('partner2@example.test');

    const resolved = resolveSeedCredentials(
      {
        SEED_PARTNER_2_EMAIL: 'partner2@example.test',
        SEED_PARTNER_2_PASSWORD: 'not-a-real-password',
        SEED_CUSTOMER_6_EMAIL: 'customer6@example.test',
        SEED_CUSTOMER_6_PASSWORD: 'not-a-real-password',
      },
      specs,
    );

    expect(resolved.get('partner2')?.email).toBe('partner2@example.test');
    expect(resolved.get('customer6')?.password).toBe('not-a-real-password');
  });
});
