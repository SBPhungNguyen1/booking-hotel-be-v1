// Payment states documented in about.md (section 3.3). The entity stores the
// status as VARCHAR(30), so this enum is the application-level source of truth.
export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
}

// Payment methods supported by the MVP. CASH is collected at the hotel,
// STRIPE and MOMO are verified through provider webhooks/IPNs. MOCK is kept
// for development and the existing test suite only; it is not offered by the
// public payment-initiation endpoint.
export enum PaymentMethod {
  MOCK = 'MOCK',
  CASH = 'CASH',
  STRIPE = 'STRIPE',
  MOMO = 'MOMO',
}
