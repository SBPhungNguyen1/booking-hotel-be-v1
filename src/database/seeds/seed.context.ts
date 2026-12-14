import type { CancellationPolicySnapshot } from '../../modules/cancellation-policies/cancellation-policy.types.js';

/**
 * Values resolved by an earlier seeder and used by a later one. Seeders run in
 * dependency order inside the same process, so the context is the only channel
 * they need; nothing is guessed or re-read from unrelated tables.
 */
export class SeedContext {
  // Seeded account key -> user id.
  readonly users = new Map<string, string>();

  // Seeded partner key -> partner_profiles id.
  readonly partners = new Map<string, string>();

  // Seeded amenity key -> amenity id.
  readonly amenities = new Map<string, string>();

  // Seeded hotel key -> hotel id.
  readonly hotels = new Map<string, string>();

  // Seeded room type key -> room type id.
  readonly roomTypes = new Map<string, string>();

  // Seeded booking key -> booking id.
  readonly bookings = new Map<string, string>();

  cancellationPolicyId: string | null = null;
  cancellationPolicySnapshot: CancellationPolicySnapshot | null = null;

  require(map: Map<string, string>, key: string, label: string): string {
    const value = map.get(key);

    if (!value) {
      throw new Error(`[Seeder] Missing ${label} "${key}"`);
    }

    return value;
  }

  userId(key: string): string {
    return this.require(this.users, key, 'user');
  }

  partnerId(key: string): string {
    return this.require(this.partners, key, 'partner');
  }

  hotelId(key: string): string {
    return this.require(this.hotels, key, 'hotel');
  }

  roomTypeId(key: string): string {
    return this.require(this.roomTypes, key, 'room type');
  }

  bookingId(key: string): string {
    return this.require(this.bookings, key, 'booking');
  }
}
