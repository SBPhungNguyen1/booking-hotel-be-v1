import { createHash } from 'node:crypto';

import {
  compareCalendarDates,
  formatCalendarDate,
  parseCalendarDate,
  todayInTimeZone,
  zonedDateTimeToInstant,
} from '../../common/utils/calendar-date.util.js';
import { formatMoney } from '../../common/utils/money.util.js';

// Development seeding runs against a throwaway database only. The guard is
// checked before any connection is opened, so a misconfigured environment
// fails without touching a single record.
export const SEED_ALLOWED_ENVIRONMENTS = ['development', 'test'] as const;

const PRODUCTION_DATABASE_PATTERN = /(^|[-_])(prod|production|live)([-_]|$)/i;

export function seedTimeZone(): string {
  return process.env.TZ ?? 'Asia/Ho_Chi_Minh';
}

export function today(): string {
  return todayInTimeZone(seedTimeZone());
}

// Negative when the date is in the past, positive when it is in the future.
export function compareToToday(date: string): number {
  return compareCalendarDates(date, today());
}

export function assertSeedEnvironment(): void {
  const environment = (process.env.NODE_ENV ?? '').trim().toLowerCase();

  if (!SEED_ALLOWED_ENVIRONMENTS.includes(environment as 'development')) {
    throw new Error(
      `[Seeder] Refusing to seed: NODE_ENV is "${environment || 'unset'}". ` +
        `Allowed values: ${SEED_ALLOWED_ENVIRONMENTS.join(', ')}.`,
    );
  }

  // Two mutually exclusive configurations are supported. A set DATABASE_URL
  // selects OP-2 (Supabase); otherwise OP-1 (local PostgreSQL) applies. The
  // selected configuration is validated strictly: an incomplete OP-2 never
  // falls back to OP-1, and vice versa.
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    // OP-2: SUPABASE
    let database: string;

    try {
      database = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
    } catch {
      throw new Error('[Seeder] Refusing to seed: DATABASE_URL is invalid.');
    }

    if (!database) {
      throw new Error(
        '[Seeder] Refusing to seed: database name could not be determined from DATABASE_URL.',
      );
    }

    if (PRODUCTION_DATABASE_PATTERN.test(database)) {
      throw new Error(
        `[Seeder] Refusing to seed "${database}": the database name looks like production.`,
      );
    }

    return;
  }

  // OP-1: LOCAL
  const database = (process.env.DB_DATABASE ?? '').trim();

  if (database.length === 0) {
    throw new Error(
      '[Seeder] Refusing to seed: no database configuration is set. ' +
        'DB_DATABASE is not set. DATABASE_URL is not set.',
    );
  }

  if (PRODUCTION_DATABASE_PATTERN.test(database)) {
    throw new Error(
      `[Seeder] Refusing to seed "${database}": the database name looks like production.`,
    );
  }
}

// Stable UUIDs make every seeded row addressable without a lookup table, so a
// second run can skip work it already did. The digits come from a SHA-1 digest
// of a human-readable key and are laid out as a version 4 UUID, because request
// DTOs validate booking ids with @IsUUID('4').
export function seedId(key: string): string {
  const hash = createHash('sha1')
    .update(`booking-hotel-seed:${key}`)
    .digest('hex');
  const variant = ((Number.parseInt(hash[16], 16) & 0x3) | 0x8).toString(16);

  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `${variant}${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join('-');
}

// Booking codes follow the production format exactly (BK- plus 16 uppercase
// hex characters) but are derived from the seed key instead of random bytes.
export function seedBookingCode(key: string): string {
  const hash = createHash('sha1')
    .update(`booking-hotel-seed-code:${key}`)
    .digest('hex');

  return `BK-${hash.slice(0, 16).toUpperCase()}`;
}

export function addDays(date: string, days: number): string {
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

export function dayOffset(days: number): string {
  return addDays(today(), days);
}

// Check-out is exclusive, matching BookingsService.getStayDates().
export function stayNights(checkIn: string, checkOut: string): string[] {
  const nights: string[] = [];
  let current = checkIn;

  while (current < checkOut) {
    nights.push(current);
    current = addDays(current, 1);
  }

  return nights;
}

export function isWeekend(date: string): boolean {
  const parts = parseCalendarDate(date);

  if (!parts) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }

  const weekday = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).getUTCDay();

  return weekday === 5 || weekday === 6;
}

// Timestamp on a business date at the hotel's local wall-clock time.
export function instantAt(date: string, time: string): Date {
  return zonedDateTimeToInstant(date, time, seedTimeZone());
}

export function money(amount: number): string {
  if (!Number.isInteger(amount)) {
    throw new RangeError(`Seed money must be an integer VND amount: ${amount}`);
  }

  return formatMoney(BigInt(amount) * 100n);
}

export interface SeedCredentialSpec {
  key: string;
  emailEnv: string;
  passwordEnv: string;
}

export interface SeedCredentials {
  email: string;
  password: string;
}

// Reads one pair of seed credentials from the environment. Empty strings are
// treated as unset so a copied `.env.example` line fails the same way as a
// missing line. Returns null instead of throwing so callers can collect every
// missing variable before reporting. Values are never logged here.
export function resolveSeedCredential(
  env: NodeJS.ProcessEnv,
  spec: SeedCredentialSpec,
): SeedCredentials | null {
  const email = env[spec.emailEnv]?.trim();
  const password = env[spec.passwordEnv];

  if (!email || !password) {
    return null;
  }

  return { email, password };
}

// Resolves every demo account up front. When anything is missing the error
// names all missing variables (never their values) so the developer can fix
// `.env` in one pass instead of discovering one failure per run.
export function resolveSeedCredentials(
  env: NodeJS.ProcessEnv,
  specs: readonly SeedCredentialSpec[],
): Map<string, SeedCredentials> {
  const resolved = new Map<string, SeedCredentials>();
  const missing: string[] = [];

  for (const spec of specs) {
    const credentials = resolveSeedCredential(env, spec);

    if (!credentials) {
      if (!env[spec.emailEnv]?.trim()) {
        missing.push(spec.emailEnv);
      }

      if (!env[spec.passwordEnv]) {
        missing.push(spec.passwordEnv);
      }

      continue;
    }

    resolved.set(spec.key, credentials);
  }

  if (missing.length > 0) {
    throw new Error(
      `[Seeder] Missing required seed environment variables: ${missing.join(', ')}. ` +
        'Copy them from .env.example into your .env and set a value for each demo account.',
    );
  }

  return resolved;
}

export function logger(scope: string): {
  info: (message: string) => void;
  skip: (message: string) => void;
} {
  return {
    info: (message: string) => console.log(`[Seeder:${scope}] ${message}`),
    skip: (message: string) => console.log(`[Seeder:${scope}] ${message}`),
  };
}
