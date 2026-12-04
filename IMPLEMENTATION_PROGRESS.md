# Implementation Progress — Hotel Booking Backend

Last updated: 2026-12-04
Branch: `feat/bookings`

This file records the actual repository state so a later session can continue
without repeating the audit. The repository remains the source of truth.

## Status legend

- `COMPLETED` — implemented and covered by tests that were executed.
- `IMPLEMENTED BUT NOT VERIFIED` — code exists, but no automated check was run
  for it in this environment.
- `PARTIAL` — some behavior is missing.
- `NOT IMPLEMENTED` — no implementation exists.

## Feature status

| Area | Status | Notes |
|---|---|---|
| Booking creation, inventory lock, snapshots, rollback | COMPLETED | PostgreSQL integration tests pass |
| Check-in inclusive / check-out exclusive dates | COMPLETED | Shared `resolveStayNights` |
| Customer booking list/detail/cancel | COMPLETED | Paid bookings cannot be cancelled |
| Hotel search with stay dates, guests, rooms, price, price sort | COMPLETED | `GET /api/hotels/search` |
| Aggregate availability check | COMPLETED | `POST /api/availability/check` |
| Booking price quote | COMPLETED | `POST /api/bookings/quote` |
| Online pending booking expiration | COMPLETED | Only `PENDING` bookings expire |
| Automatic completion after checkout | COMPLETED | `CONFIRMED → COMPLETED` cron + `completed_at` |
| CASH initiation and collection | COMPLETED | Partner ownership enforced, idempotent |
| Stripe Checkout + webhook verification | IMPLEMENTED BUT NOT VERIFIED | Real Stripe REST API, real signature scheme; no sandbox call |
| MoMo request + IPN verification | IMPLEMENTED BUT NOT VERIFIED | Real MoMo v2 fields/signatures; no sandbox call |
| Partner booking list/detail/cancel/payments | COMPLETED | Scoped to owned hotels |
| Admin booking list/detail/status/cash | COMPLETED | Invalid transitions and paid cancellations rejected |
| Refunds | NOT IMPLEMENTED (out of scope) | No refund table/API/gateway |
| Coupons/promotions/rate plans | NOT IMPLEMENTED (out of scope) | — |
| HTTP booking/payment e2e | NOT IMPLEMENTED | Integration tests call services against real PostgreSQL |

## Database and migrations

Migration: `src/database/migrations/1733400000000-AddPaymentProvidersAndLifecycle.ts`

It adds, idempotently:

- `payments.provider`, `provider_reference`, `payment_url`, `failure_reason`,
  `collected_by_id`, `collected_at`.
- Indexes on `payments(provider_reference)`, `payments(booking_id, status)`.
- FK `FK_payments_collected_by` → `users(id)` `ON DELETE SET NULL`.
- `bookings.completed_at`.
- Indexes `bookings(status, expires_at)` and `bookings(customer_id, created_at)`.

It is reversible. `down()` was executed and the columns were verified absent,
then `up()` was executed again.

Commands (the installed `typeorm-extension` has no migration CLI and `ts-node`
is not installed, so a compiled runner is used):

```bash
npm run migration:show
npm run migration:run
npm run migration:revert
```

The baseline schema was previously created by TypeORM synchronize in development.
`synchronize` remains enabled only when `NODE_ENV=development`. There is still no
baseline migration for the pre-existing tables; the new migration is additive and
safe to apply to an existing schema.

## Verification executed in this session

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc -p tsconfig.json --noEmit` | pass |
| Build | `npm run build` | pass |
| Lint | `npm run lint` | 0 errors, 2 pre-existing warnings |
| Unit/integration | `npx vitest run` | 53 files, 677 tests passed |
| E2E | `npm run test:e2e` | 3 files, 7 tests passed |

The PostgreSQL integration suite ran against the local test database (not
skipped). Stripe and MoMo were tested only with locally generated signatures;
no real provider sandbox request was made.

### Root causes of the 23 previously failing tests

No test was deleted, skipped, or weakened.

| Failing area | Root cause | Fix |
|---|---|---|
| `auth.service.spec.ts` | User fixture omitted `is_active`, so refresh rotation hit the inactive-user path | Fixture sets `is_active: true` |
| `users.service.spec.ts` | QueryBuilder mock omitted `distinct`, which the list query now uses | Mock includes `distinct` |
| `partners.service.spec.ts` | Test module omitted the `UserEntity` repository required by admin partner creation | Register the repository provider |
| `bookings.service.spec.ts` | Production cancellation path did not reliably reject a booking with a successful payment | Guard selects and checks payment status before releasing inventory |


## Payment status detail

### CASH

- Customer initiation creates a PENDING cash payment and confirms the booking.
- `expires_at` is cleared, so the online expiration job cannot expire it.
- Only a Partner that owns the booking hotel or an Admin can collect.
- Collection sets `SUCCESS`, `collected_by_id`, `collected_at`, `paid_at`.
- Duplicate collection is idempotent.
- Customer collection is forbidden.
- It cannot change a Stripe/MoMo payment.

### STRIPE

- Implemented `StripeProvider` over the Stripe REST API
  (`/v1/checkout/sessions`) because the `stripe` package could not be installed
  in this offline environment. It is a real API integration, not a mock.
- Webhook verification implements Stripe's documented `t=...,v1=...` HMAC-SHA256
  scheme over the raw body, with a 300-second replay tolerance.
- Amount/currency are validated before any state change; VND is handled as a
  zero-decimal currency.
- Duplicate events and out-of-order failure events are safe.
- Not verified against the Stripe sandbox.

### MOMO

- Implements MoMo v2 `captureWallet` request creation and HMAC-SHA256 signatures.
- Verifies IPN signatures over the documented field order.
- Validates partner code, amount, currency and transaction reference.
- Not verified against the MoMo sandbox.

## Known limitations

1. A verified online payment that arrives after booking expiration or
   cancellation cannot confirm the booking. It is recorded as `SUCCESS` with a
   `failure_reason` for reconciliation. Refunds are out of scope, so the funds
   are not automatically reversed.
2. Pending online payment rows are not moved to an `EXPIRED` payment status when
   the booking expires, because the existing payment enum has no such value. The
   booking expiry remains exactly-once and the payment cannot later confirm the
   expired booking.
3. There is no client `Idempotency-Key` for booking creation. Concurrent payment
   initiation is serialized by the booking row lock and rejected with `409`.
4. No HTTP end-to-end booking/payment test; integration tests exercise the
   services against real PostgreSQL.
5. No live Stripe or MoMo sandbox verification (credentials unavailable).

## Files changed in this implementation

New:
- `src/database/migrations/1733400000000-AddPaymentProvidersAndLifecycle.ts`
- `src/database/migrate.ts`
- `src/common/utils/stay-date.util.ts`
- `src/modules/bookings/dto/booking-quote-response.dto.ts`
- `src/modules/bookings/dto/quote-booking.dto.ts`
- `src/modules/bookings/dto/query-partner-booking.dto.ts`
- `src/modules/bookings/dto/update-admin-booking-status.dto.ts`
- `src/modules/bookings/partner-bookings.controller.ts`
- `src/modules/hotels/dto/search-hotels.dto.ts`
- `src/modules/room-inventories/availability.controller.ts`
- `src/modules/room-inventories/dto/check-availability.dto.ts`
- `src/modules/room-inventories/dto/availability-check-response.dto.ts`
- `src/modules/payments/providers/payment-provider.types.ts`
- `src/modules/payments/providers/cash.provider.ts`
- `src/modules/payments/providers/stripe.provider.ts`
- `src/modules/payments/providers/momo.provider.ts`
- `src/modules/payments/providers/payment-provider.registry.ts`
- `src/modules/payments/providers.controller.ts`
- `src/modules/payments/cash-collection.controller.ts`
- `src/modules/payments/dto/initiate-payment.dto.ts`
- `src/modules/payments/dto/payment-initiation-response.dto.ts`
- `src/modules/payments/payment-providers.spec.ts`
- `src/modules/payments/payments.cash.spec.ts`
- `IMPLEMENTATION_PROGRESS.md`

Modified:
- `src/modules/bookings/bookings.service.ts`
- `src/modules/bookings/bookings.controller.ts`
- `src/modules/bookings/admin-bookings.controller.ts`
- `src/modules/bookings/bookings.module.ts`
- `src/modules/bookings/dto/booking-response.dto.ts`
- `src/modules/bookings/dto/query-booking.dto.ts`
- `src/modules/bookings/dto/query-admin-booking.dto.ts`
- `src/modules/bookings/entities/booking.entity.ts`
- `src/modules/bookings/bookings.service.spec.ts`
- `src/modules/bookings/bookings.integration.spec.ts`
- `src/modules/hotels/hotels.service.ts`
- `src/modules/hotels/public-hotels.controller.ts`
- `src/modules/room-inventories/room-inventories.service.ts`
- `src/modules/room-inventories/room-inventories.module.ts`
- `src/modules/payments/payments.service.ts`
- `src/modules/payments/payments.controller.ts`
- `src/modules/payments/payments.module.ts`
- `src/modules/payments/entities/payment.entity.ts`
- `src/modules/payments/dto/payment-response.dto.ts`
- `src/common/enums/payment.enum.ts`
- `src/main.ts`
- `src/i18n/en/errors.json`, `src/i18n/vi/errors.json`
- `src/i18n/en/validation.json`, `src/i18n/vi/validation.json`
- `.env.example`
- `package.json`
- `src/database/data-source.ts`
- Test setups fixed in `auth.service.spec.ts`, `users.service.spec.ts`,
  `partners.service.spec.ts`

## Exact next recommended task

Verify Stripe and MoMo against their sandboxes with real test credentials:
create a real Checkout Session / MoMo payment, complete a sandbox payment, and
confirm the callback path end to end. Until that is done, keep both providers
marked `IMPLEMENTED BUT NOT VERIFIED`.
