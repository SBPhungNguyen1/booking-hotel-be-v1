import { describe, expect, it } from 'vitest';

import { HotelStatus } from '../../common/enums/hotel-status.enum.js';
import {
  AMENITIES,
  BOOKINGS,
  EXTRA_USERS,
  HOTELS,
  PARTNER_PROFILES,
  REVIEWS,
  ROOM_TYPES,
  roomType,
} from './seed-data.js';

describe('seed catalog invariants', () => {
  it('seeds 30 hotels with unique slugs across 5 partners, 6 hotels each', () => {
    expect(HOTELS).toHaveLength(30);
    expect(new Set(HOTELS.map((h) => h.slug)).size).toBe(30);
    expect(new Set(HOTELS.map((h) => h.key)).size).toBe(30);

    const byPartner = new Map<string, number>();
    for (const hotel of HOTELS) {
      byPartner.set(hotel.partnerKey, (byPartner.get(hotel.partnerKey) ?? 0) + 1);
    }

    expect(
      [...byPartner.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    ).toEqual([
      ['partner1', 6],
      ['partner2', 6],
      ['partner3', 6],
      ['partner4', 6],
      ['partner5', 6],
    ]);
  });

  it('gives every hotel at least 3 room types (at least 90 rooms total)', () => {
    expect(ROOM_TYPES.length).toBeGreaterThanOrEqual(90);
    expect(new Set(ROOM_TYPES.map((r) => r.key)).size).toBe(ROOM_TYPES.length);

    for (const hotel of HOTELS) {
      const count = ROOM_TYPES.filter((r) => r.hotelKey === hotel.key).length;
      expect(count, hotel.key).toBeGreaterThanOrEqual(3);
    }

    // Room names stay unique inside a hotel (the room seeder looks them up
    // by hotel + name).
    for (const hotel of HOTELS) {
      const names = ROOM_TYPES.filter((r) => r.hotelKey === hotel.key).map(
        (r) => r.name,
      );
      expect(new Set(names).size, hotel.key).toBe(names.length);
    }
  });

  it('keeps most hotels approved and discoverable, with valid statuses', () => {
    const approved = HOTELS.filter(
      (h) => h.status === HotelStatus.APPROVED,
    ).length;
    expect(approved).toBeGreaterThanOrEqual(25);

    for (const hotel of HOTELS) {
      expect(Object.values(HotelStatus)).toContain(hotel.status);
      expect(hotel.country).toBe('Viet Nam');
      expect(hotel.latitude).toMatch(/^-?\d+\.\d+$/);
      expect(hotel.longitude).toMatch(/^-?\d+\.\d+$/);
    }
  });

  it('only references amenities from the shared catalog', () => {
    const known = new Set(AMENITIES.map((a) => a.key));
    expect(known.size).toBe(AMENITIES.length);

    for (const hotel of HOTELS) {
      expect(hotel.amenityKeys.length, hotel.key).toBeGreaterThanOrEqual(3);
      for (const key of hotel.amenityKeys) {
        expect(known.has(key), `${hotel.key} -> ${key}`).toBe(true);
      }
    }
  });

  it('seeds 5 partner profiles and env-driven demo accounts without credentials', () => {
    expect(PARTNER_PROFILES.map((p) => p.key)).toEqual([
      'partner1',
      'partner2',
      'partner3',
      'partner4',
      'partner5',
    ]);

    const partners = EXTRA_USERS.filter((u) => u.role === 'PARTNER');
    const customers = EXTRA_USERS.filter((u) => u.role === 'CUSTOMER');
    expect(partners).toHaveLength(4); // partner1 comes from user.seeder.ts
    expect(customers).toHaveLength(9); // customer1 comes from user.seeder.ts

    for (const account of EXTRA_USERS) {
      expect(account.emailEnv).toMatch(/^SEED_(PARTNER|CUSTOMER)_\d+_(EMAIL)$/);
      expect(account.passwordEnv).toMatch(
        /^SEED_(PARTNER|CUSTOMER)_\d+_PASSWORD$/,
      );
      expect(account.emailEnv.replace('_EMAIL', '_PASSWORD')).toBe(
        account.passwordEnv,
      );
      expect('email' in account).toBe(false);
      expect('password' in account).toBe(false);
    }
  });

  it('keeps bookings and reviews pointing at resolvable rooms and hotels', () => {
    const hotelKeys = new Set(HOTELS.map((h) => h.key));

    for (const booking of BOOKINGS) {
      expect(hotelKeys.has(booking.hotelKey), booking.key).toBe(true);
      for (const roomSeed of booking.rooms) {
        expect(roomType(roomSeed.roomKey).hotelKey).toBe(booking.hotelKey);
      }
    }

    const bookingKeys = new Set(BOOKINGS.map((b) => b.key));
    for (const review of REVIEWS) {
      expect(bookingKeys.has(review.bookingKey), review.key).toBe(true);
      expect(review.rating).toBeGreaterThanOrEqual(1);
      expect(review.rating).toBeLessThanOrEqual(5);
    }
  });
});
