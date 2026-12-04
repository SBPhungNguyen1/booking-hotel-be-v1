// No expiration policy exists in the codebase, so it is configurable through
// BOOKING_EXPIRATION_MINUTES and defaults to 15 minutes.
export const DEFAULT_BOOKING_EXPIRATION_MINUTES = 15;

// Maximum occupied nights per booking. Matches the inventory range cap.
export const MAX_BOOKING_STAY_NIGHTS = 366;

// Number of expired bookings processed per scheduler tick.
export const BOOKING_EXPIRATION_BATCH_SIZE = 50;
