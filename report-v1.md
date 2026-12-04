# Booking Module Readiness Audit — `report-v1`

| Item | Value |
|---|---|
| Project | Booking-Hotel / OTA backend (NestJS + TypeORM + PostgreSQL + Redis + JWT RBAC) |
| Branch audited | `feat/bookings` |
| Audit date | 2026-12-04 |
| Audit type | Read-only source audit (no source or config modified) |
| Documentation baseline | `note-v1.md` / `about.md` (identical ERD and requirements text) |
| Code baseline | `src/**` at the time of audit |
| Report purpose | Implementation specification for the remaining Booking module work |

**Status legend used throughout**

- `IMPLEMENTED` — code exists, is wired to an HTTP route or scheduler, and enforces the stated behaviour.
- `PARTIAL` — code exists but a required part of the behaviour, route, constraint, or verification is absent.
- `MISSING` — no implementation exists.
- `UNVERIFIED` — exists or is claimed, but could not be confirmed without running a database, gateway, or test suite.

---

## 1. Executive Summary

### 1.1 Overall verdict

The repository contains a **strong, coherent booking-core implementation**: transactional inventory reservation with PostgreSQL pessimistic row locks, backend-computed nightly pricing with immutable snapshots, atomic booking creation, exactly-once inventory release on cancellation/expiration, and ownership-based authorization. This is materially better than a scaffold.

However, the application is **not ready for end-to-end customer bookings**. The booking lifecycle is structurally one-way: a booking can be created, expired, or cancelled, but **it can never be paid or confirmed through any HTTP API**. `PaymentsService.createAttempt()`, `processSuccess()`, and `processFailure()` exist and are tested only by direct method calls in specs; no controller exposes them, and no payment gateway or payment-provider abstraction exists. Every created booking is therefore a 15-minute hold that will be auto-expired and released. Cancellation of an already-paid booking has **no refund path at all**, even though `PaymentStatus.REFUNDED` is defined.

**Overall booking readiness score: 52 / 100.**

### 1.2 Scoring criteria

| Area | Weight | Awarded | Rationale |
|---|---:|---:|---|
| Database schema / ERD consistency | 15 | 8 | Entities exist and most columns match, but there are **no migrations**, several documented checks/indexes are missing, `bookings.status` is a PG enum instead of `VARCHAR(30)`, and three naming/length mismatches exist. |
| Availability & concurrency | 20 | 15 | Per-night validation, `is_closed`, `reserved_rooms`, deterministic lock ordering and `pessimistic_write` are all correctly implemented and tested by an integration spec. Missing a date/guest-aware search API and a distributed job/queue story. |
| Pricing & price snapshots | 10 | 8 | Server-side only; per-night prices from `room_inventories`; decimal-safe money util; item + nightly snapshots persisted. No discounts, no quote endpoint, `unit_price_snapshot` semantics ambiguous for variable nightly rates. |
| Atomic booking creation | 15 | 11 | One transaction covers inventory, booking, items, nights, and initial history; partial failure rolls back. Booking-code race returns 500 rather than 409; no idempotency key for retried client requests. |
| Payment initiation & verification | 20 | 1 | **No HTTP route, no gateway, no signature verification, no payment URL.** Service-only primitives exist. |
| Confirmation / expiration lifecycle | 10 | 6 | `applyStatusTransition()`, `expireBookingById()`, and the cron job are correct and idempotent. Cron is disabled by default; payment after expiry is rejected without compensation; `COMPLETED` is unreachable. |
| Cancellation & refund | 5 | 1 | Cancellation and inventory release work; refunds, cancellation policies, partner/admin cancellation, and refund tracking are entirely absent. |
| API completeness / authorization / tests | 5 | 2 | Customer and admin read APIs plus ownership checks are solid; partner booking APIs, admin transitions, HTTP-level booking e2e, and rate limiting are missing. |
| **Total** | **100** | **52** | |

### 1.3 Already functional

- Atomic room booking creation with per-night inventory reservation (`BookingsService.create()` in `src/modules/bookings/bookings.service.ts`).
- Backend-authoritative pricing with `DECIMAL(12,2)`-safe arithmetic (`src/common/utils/money.util.ts`) and persisted `booking_items` / `booking_item_nights` snapshots.
- Overbooking prevention under concurrency via `SELECT … FOR UPDATE` (`RoomInventoriesService.withInventoryLock()`, `reserveRooms()`).
- Booking expiration with exactly-once inventory release (`BookingsService.expireBookingById()`, `expirePendingBookings()`).
- Customer cancellation with exactly-once release (`BookingsService.cancel()`).
- Ownership authorization (IDOR-resistant 404s) for bookings, items, nights, and payments.
- Initial and subsequent status history records (`recordInitialHistory()`, `applyStatusTransition()`).
- HTTP-surface inventory management and public availability reads.

### 1.4 Partially functional

- Payment layer: `createAttempt()` / `processSuccess()` / `processFailure()` are implemented and unit/integration tested, but unreachable from HTTP.
- Hotel discovery: hotel search exists (`GET /api/hotels`), but cannot filter by dates, guests, room count, or price, and does not join availability.
- Booking lifecycle: `CONFIRMED → COMPLETED` is allowed by `ALLOWED_TRANSITIONS` but nothing ever performs it.
- Schema governance: entities are rich, but the database is created by `synchronize: true` in development only.
- Admin booking management: read-only (`GET /api/admin/bookings`, `GET /api/admin/bookings/:id`); no transitions.

### 1.5 Missing critical capabilities

1. Customer payment initiation endpoint (booking can never become `CONFIRMED`).
2. Payment gateway/webhook callback endpoint and signature verification.
3. Payment provider abstraction and a real/mock gateway adapter.
4. Refund domain (table, service, provider call, status tracking).
5. Cancellation policy evaluation (free-cancel window, penalties).
6. Partner booking visibility/management scoped by hotel ownership.
7. Admin/partner booking status transitions and automatic completion after checkout.
8. Database migrations and the DB-level checks/indexes documented in `note-v1.md` §6.
9. HTTP-level end-to-end booking/payment tests.

### 1.6 What prevents real customer bookings today

A customer can search, select dates, create a booking, and have inventory held — but there is **no way to pay**. `POST /api/bookings` yields a `PENDING` booking with `expires_at` (default 15 minutes). With `ENABLE_CRON=true`, `BookingsService.expirePendingBookings()` will release it; with the documented default `ENABLE_CRON=false`, it remains `PENDING` and inventory stays reserved indefinitely. Either way, no route can move it to `CONFIRMED`. Real money cannot be collected, and if a payment were injected manually, cancellation would keep the money because no refund exists.

---

## 2. Existing Implementation Inventory

### 2.1 Modules

| Module | Path | Responsibility | Booking relevance |
|---|---|---|---|
| `AppModule` | `src/app.module.ts` | Root wiring, TypeORM, i18n, schedule, Redis | Registers `ScheduleModule.forRoot()`, `BookingsModule`, `PaymentsModule` |
| `BookingsModule` | `src/modules/bookings/bookings.module.ts` | Booking lifecycle, history, admin reads | Core |
| `BookingItemsModule` | `src/modules/booking-items/booking-items.module.ts` | Item persistence + reads | Core |
| `BookingItemNightsModule` | `src/modules/booking-item-nights/booking-item-nights.module.ts` | Nightly snapshot persistence + reads | Core |
| `PaymentsModule` | `src/modules/payments/payments.module.ts` | Payment attempts, success/failure primitives | Core (unwired) |
| `RoomInventoriesModule` | `src/modules/room-inventories/room-inventories.module.ts` | Daily inventory, reserve/release, public availability | Core |
| `RoomsModule` | `src/modules/rooms/rooms.module.ts` | Room type CRUD, public room reads | Dependency |
| `HotelsModule` | `src/modules/hotels/hotels.module.ts` | Hotel lifecycle, public search/details | Dependency |
| `PartnersModule` | `src/modules/partners/partners.module.ts` | Partner profile | Authorization dependency |
| `AuthModule` | `src/modules/auth/auth.module.ts` | JWT, refresh tokens, global guards | Security dependency |
| `RedisModule` | `src/modules/redis/redis.module.ts` | `ioredis` client under `REDIS_CLIENT` | Used only by auth; **not** by booking/payment |
| `UsersModule`, `RolesModule`, `CategoriesModule`, `AmenitiesModule`, `HotelImagesModule`, `RoomImagesModule` | `src/modules/*` | Supporting domains | Search/detail dependencies |

### 2.2 Entities (booking domain and dependencies)

| Entity | Table | File |
|---|---|---|
| `BookingEntity` | `bookings` | `src/modules/bookings/entities/booking.entity.ts` |
| `BookingStatusHistoryEntity` | `booking_status_history` | `src/modules/bookings/entities/booking-status-history.entity.ts` |
| `BookingItemEntity` | `booking_items` | `src/modules/booking-items/entities/booking-item.entity.ts` |
| `BookingItemNightEntity` | `booking_item_nights` | `src/modules/booking-item-nights/entities/booking-item-night.entity.ts` |
| `PaymentEntity` | `payments` | `src/modules/payments/entities/payment.entity.ts` |
| `RoomInventoryEntity` | `room_inventories` | `src/modules/room-inventories/entities/room-inventory.entity.ts` |
| `RoomEntity` | `room_types` | `src/modules/rooms/entities/room.entity.ts` |
| `HotelEntity` | `hotels` | `src/modules/hotels/entities/hotel.entity.ts` |
| `UserEntity` | `users` | `src/modules/users/entities/user.entity.ts` |
| `RoleEntity` | `roles` | `src/modules/roles/entities/role.entity.ts` |
| `PartnerEntity` | `partner_profiles` | `src/modules/partners/entities/partner.entity.ts` |
| `UserTokenEntity` | `refresh_tokens` | `src/modules/auth/entities/auth.entity.ts` |
| `OAuthAccountEntity` | `oauth_accounts` | `src/modules/auth/entities/oauth-account.entity.ts` |
| `HotelImageEntity` | `hotel_images` | `src/modules/hotel-images/entities/hotel-image.entity.ts` |
| `RoomImageEntity` | `room_images` | `src/modules/room-images/entities/room-image.entity.ts` |
| `CategoryEntity` | `amenity_categories` | `src/modules/categories/entities/category.entity.ts` |
| `AmenityEntity` | `amenities` | `src/modules/amenities/entities/amenity.entity.ts` |

`user_roles` exists only as an implicit TypeORM `@JoinTable` on `UserEntity.roles`; there is no entity.

### 2.3 Controllers and exposed routes

Global prefix is `api` (`src/main.ts`), so every route below is under `/api`.

| Method | Path | Controller method | Guard/roles |
|---|---|---|---|
| `POST` | `/auth/login` | `AuthController.login` | `@Public()` |
| `POST` | `/auth/register` | `AuthController.register` | `@Public()` |
| `POST` | `/auth/refresh` | `AuthController.refresh` | `@Public()` |
| `POST` | `/auth/logout` | `AuthController.logout` | JWT |
| `GET` | `/auth/google`, `/auth/google/callback` | `AuthController` | Google guard |
| `GET` | `/hotels` | `PublicHotelsController.findAll` | `@Public()` |
| `GET` | `/hotels/:slug` | `PublicHotelsController.findOne` | `@Public()` |
| `GET` | `/hotels/:slug/amenities` | `PublicHotelsController.findAmenities` | `@Public()` |
| `GET` | `/public/hotels/:hotelId/rooms` | `PublicRoomsController.findAll` | `@Public()` |
| `GET` | `/public/hotels/:hotelId/rooms/:roomId` | `PublicRoomsController.findOne` | `@Public()` |
| `GET` | `/public/hotels/:hotelId/rooms/:roomId/availability` | `PublicRoomAvailabilityController.findAll` | `@Public()` |
| `POST` | `/bookings` | `BookingsController.create` | `CUSTOMER` |
| `GET` | `/bookings/my` | `BookingsController.findMy` | `CUSTOMER` |
| `GET` | `/bookings/:id` | `BookingsController.findOne` | `CUSTOMER` |
| `POST` | `/bookings/:id/cancel` | `BookingsController.cancel` | `CUSTOMER` |
| `GET` | `/bookings/:bookingId/items` | `BookingItemsController.findAll` | `CUSTOMER`, `ADMIN` |
| `GET` | `/bookings/:bookingId/items/:itemId` | `BookingItemsController.findOne` | `CUSTOMER`, `ADMIN` |
| `GET` | `/bookings/:bookingId/items/:itemId/nights` | `BookingItemNightsController.findAll` | `CUSTOMER`, `ADMIN` |
| `GET` | `/bookings/:bookingId/payments` | `PaymentsController.findByBooking` | `CUSTOMER`, `ADMIN` |
| `GET` | `/payments/:id` | `PaymentsController.findOne` | `CUSTOMER`, `ADMIN` |
| `GET` | `/admin/bookings` | `AdminBookingsController.findAll` | `ADMIN` |
| `GET` | `/admin/bookings/:id` | `AdminBookingsController.findOne` | `ADMIN` |
| `POST/GET/PATCH/DELETE` | `/hotels/...`, `/hotels/:hotelId/rooms/...`, `/hotels/:hotelId/rooms/:roomId/inventories/...` | `HotelsController`, `RoomsController`, `RoomInventoriesController`, image controllers | `PARTNER` / `ADMIN` |

### 2.4 Services and key methods

| Service | File | Booking-relevant methods |
|---|---|---|
| `BookingsService` | `src/modules/bookings/bookings.service.ts` | `create()`, `applyStatusTransition()`, `cancel()`, `expireBookingById()`, `expirePendingBookings()` (`@Cron(EVERY_MINUTE)`), `findOne()`, `findMyBookings()`, `adminFindAll()`, `adminFindOne()`, `loadBookingDetail()`, `assertBookingAccess()`, `getStayDates()`, `createUniqueBookingCode()`, `releaseBookingInventory()`, `recordInitialHistory()` |
| `BookingItemsService` | `src/modules/booking-items/booking-items.service.ts` | `createMany()`, `findByBooking()`, `findOne()`, `findItemsWithNights()` |
| `BookingItemNightsService` | `src/modules/booking-item-nights/booking-item-nights.service.ts` | `createMany()`, `findByItem()` |
| `PaymentsService` | `src/modules/payments/payments.service.ts` | `createAttempt()` (internal), `processSuccess()` (internal), `processFailure()` (internal), `findForBooking()`, `findOne()` |
| `RoomInventoriesService` | `src/modules/room-inventories/room-inventories.service.ts` | `reserveRooms()`, `releaseRooms()`, `withInventoryLock()`, `findPublicAvailability()`, `create()`, `bulkCreate()`, `update()`, `remove()` |
| `HotelsService` | `src/modules/hotels/hotels.service.ts` | `findPublicAll()`, `findPublicOne()`, `findPublicAmenities()`, `approve()`, `reject()`, `suspend()` |
| `RoomsService` | `src/modules/rooms/rooms.service.ts` | `findPublicAll()`, `findPublicOne()`, `create()`, `update()`, capacity validation (`assertCapacityCompatible()`) |

### 2.5 DTOs

| DTO | File | Notes |
|---|---|---|
| `CreateBookingDto` | `src/modules/bookings/dto/create-booking.dto.ts` | `hotel_id`, dates, `adults`, `children`, guest fields, `items[]`; no prices accepted |
| `CreateBookingItemDto` | `src/modules/booking-items/dto/create-booking-item.dto.ts` | `room_type_id`, `quantity ≥ 1`, `adults ≥ 1`, `children ≥ 0` |
| `BookingResponseDto` | `src/modules/bookings/dto/booking-response.dto.ts` | Includes items, optional payments and status history |
| `BookingStatusHistoryResponseDto` | `src/modules/bookings/dto/booking-status-history-response.dto.ts` | Read-only history |
| `QueryBookingDto` / `QueryAdminBookingDto` | `src/modules/bookings/dto/query-*.ts` | Status/code/check-in filters, sort whitelist, pagination |
| `PaymentResponseDto` | `src/modules/payments/dto/payment-response.dto.ts` | Read model only; **no create/callback DTO exists** |
| `PublicRoomAvailabilityResponseDto` | `src/modules/room-inventories/dto/public-room-availability-response.dto.ts` | `has_inventory`, `is_closed`, `available_rooms`, `bookable_rooms`, `price_per_night` |
| `QueryPublicAvailabilityDto` | `src/modules/room-inventories/dto/query-public-availability.dto.ts` | Inclusive `start_date`/`end_date` |

### 2.6 Enums

| Enum | File | Values |
|---|---|---|
| `BookingStatus` | `src/common/enums/booking.enum.ts` | `PENDING`, `CONFIRMED`, `CANCELLED`, `COMPLETED`, `EXPIRED` |
| `PaymentStatus` | `src/common/enums/payment.enum.ts` | `PENDING`, `SUCCESS`, `FAILED`, `REFUNDED` |
| `PaymentMethod` | `src/common/enums/payment.enum.ts` | `MOCK`, `CASH` |
| `RoleEnum` | `src/common/enums/roles.enum.ts` | `ADMIN`, `PARTNER`, `CUSTOMER` |
| `HotelStatus` | `src/common/enums/hotel-status.enum.ts` | `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `SUSPENDED` |

### 2.7 Migrations and schema management

- **No migration files exist.** `src/database/` contains only `data-source.ts` and `seeds/`.
- `src/app.module.ts` sets `synchronize: configService.getOrThrow('NODE_ENV') === 'development'`.
- `src/database/data-source.ts` has no `migrations` or `migrationsRun` configuration and no migration scripts in `package.json`.
- Therefore the schema is created only by TypeORM synchronization in development; there is no repeatable production provisioning path.

### 2.8 Guards and security wiring

| Component | File | Behaviour |
|---|---|---|
| `JwtAuthGuard` | `src/modules/auth/guards/auth.guard.ts` | Global via `APP_GUARD`; bypasses handlers/classes marked `@Public()` |
| `RolesGuard` | `src/modules/auth/guards/roles.guard.ts` | Global via `APP_GUARD`; any-of role match from `user.roles` (or legacy `user.role`) |
| `Roles` decorator | `src/common/decorators/role.decorator.ts` | Metadata read by `RolesGuard` |
| `Public` decorator | `src/common/decorators/public.decorator.ts` | Metadata read by `JwtAuthGuard` |
| Global validation | `src/main.ts` | `I18nValidationPipe({ transform: true, whitelist: true })` |
| Response envelope | `src/common/interceptors/transform.interceptor.ts` | Wraps successful responses |

Both guards are registered in `src/modules/auth/auth.module.ts` (`APP_GUARD` with `useExisting: JwtAuthGuard`, and `useClass: RolesGuard`), so `@Roles()` on booking controllers is enforced.

### 2.9 Scheduled jobs and background processing

| Job | Location | Behaviour |
|---|---|---|
| Booking expiration | `BookingsService.expirePendingBookings()` — `@Cron(CronExpression.EVERY_MINUTE)` | Runs only when `ENABLE_CRON === 'true'`; selects up to `BOOKING_EXPIRATION_BATCH_SIZE` (50) `PENDING` bookings with `expires_at <= now`, calls `expireBookingById()` |
| Expiration constants | `src/modules/bookings/booking.constants.ts` | 15-minute default TTL, 366-night max stay, batch 50 |

`@nestjs/bullmq` and `bullmq` are installed but **no `BullModule`, `@Processor`, or queue is registered anywhere**. No Redis-based locks or idempotency keys exist; Redis is used only by `AuthService` / `JwtStrategy` for refresh-token state.

### 2.10 Payment integration

| Item | Status | Evidence |
|---|---|---|
| `PaymentEntity` and schema | Implemented | `src/modules/payments/entities/payment.entity.ts` |
| Payment attempt creation logic | Implemented, unreachable | `PaymentsService.createAttempt()` |
| Success/failure state machine | Implemented, unreachable | `PaymentsService.processSuccess()`, `processFailure()` |
| HTTP initiation route | **Missing** | `PaymentsController` has only two `GET` routes |
| HTTP callback/webhook route | **Missing** | No controller references `processSuccess` / `processFailure` |
| Gateway adapter / provider SDK | **Missing** | No `PaymentProvider` interface, no VNPay/MoMo/Stripe/mock gateway client |
| Signature / secret verification | **Missing** | No raw-body handling, no HMAC or IP allowlist |
| Refund | **Missing** | `PaymentStatus.REFUNDED` is never assigned anywhere in `src/` |
| Payment DTOs for input | **Missing** | Only `PaymentResponseDto` exists |

`PaymentsService` is exported by `PaymentsModule` but is imported nowhere outside its own folder; the only consumers are `src/modules/payments/payments.service.spec.ts` and `src/modules/bookings/bookings.integration.spec.ts`, which call it directly.

### 2.11 Supporting utilities

| Utility | File | Purpose |
|---|---|---|
| Calendar dates | `src/common/utils/calendar-date.util.ts` | Timezone-safe `YYYY-MM-DD` parsing, enumeration, comparison |
| Money | `src/common/utils/money.util.ts` | BigInt minor-unit arithmetic, `DECIMAL(12,2)` bounds |
| Calendar validator | `src/common/validators/is-calendar-date.decorator.ts` | Rejects impossible dates at DTO level |
| i18n messages | `src/i18n/en/errors.json`, `src/i18n/vi/errors.json`, `validation.json` | Booking/payment/inventory errors |

### 2.12 Tests

| Test | File | Scope |
|---|---|---|
| Unit | `src/modules/bookings/bookings.service.spec.ts` | Dates, transitions, authorization, expiration |
| Unit | `src/modules/payments/payments.service.spec.ts` | Attempt creation, success/failure, amount mismatch |
| Unit | `src/modules/booking-items/booking-items.service.spec.ts`, `src/modules/booking-item-nights/booking-item-nights.service.spec.ts` | Persistence/reads |
| Unit | `src/modules/room-inventories/room-inventories.service.spec.ts` | Inventory management, reserve/release |
| Integration (real PostgreSQL, auto-skips if unreachable) | `src/modules/bookings/bookings.integration.spec.ts` | Reservation, rollback, concurrency, cancellation, expiration, snapshots, payment idempotency, authorization |
| E2E | `test/app.e2e-spec.ts`, `test/i18n.e2e-spec.ts`, `test/swagger.e2e-spec.ts` | App bootstrap, i18n, Swagger — **no booking/payment e2e** |

The integration suite covers exactly the important invariants (`never lets concurrent requests overbook the last room`, `cancels once and releases inventory exactly once`, `expires a pending booking once and releases inventory once`, `confirms the booking once for duplicate success notifications`). It was **not executed during this audit**; its outcome is `UNVERIFIED` here. It also calls `PaymentsService` directly, which confirms that payment works as a service but not as an API.

### 2.13 Configuration

`.env.example` documents `NODE_ENV`, `TZ`, `ENABLE_CRON=false`, `BOOKING_EXPIRATION_MINUTES=15`, PostgreSQL, JWT, Redis, MinIO, and Google OAuth. No secrets are reproduced here.

---

## 3. ERD Consistency Report

Baseline: `note-v1.md` §4.5, §4.6, §5 (Mermaid ERD), §6 (constraints/indexes), and `about.md` §3.3 for status names.

| Entity | ERD consistency | Missing or incorrect fields | Missing constraints | Notes |
|---|---|---|---|---|
| `bookings` | **Partially consistent** | `booking_code` is `VARCHAR(50)` vs ERD `VARCHAR(30)`; `status` is a PostgreSQL enum (`BookingStatus`) vs ERD `VARCHAR(30)`; extra `deleted_at` from `BaseEntity` not in ERD | No `INDEX(status, expires_at)`; `INDEX(customer_id)` instead of documented `INDEX(customer_id, created_at)`; no DB `CHECK (check_out_date > check_in_date)`; no `CHECK (total_amount >= 0)` | `booking_code` unique index exists; `customer_id` FK `RESTRICT`; `expires_at`, `confirmed_at`, `cancelled_at` present; no inverse `status_history` relation |
| `booking_items` | **Consistent** | Extra `updated_at` and `deleted_at` from `BaseEntity` (ERD lists only `created_at`) | No DB `CHECK (quantity > 0)` | `booking_id` FK `CASCADE`, `room_type_id` FK `RESTRICT`; `INDEX(booking_id)`, `INDEX(room_type_id)`; `unit_price_snapshot` typed `string` |
| `booking_item_nights` | **Consistent** | Extra `updated_at` / `deleted_at` | No DB `CHECK (quantity > 0)`; no `CHECK (subtotal >= 0)` | `UNIQUE(booking_item_id, stay_date)` is implemented exactly; FK `CASCADE` |
| `booking_status_history` | **Consistent** | None (correctly does **not** extend `BaseEntity`) | None documented beyond index | `INDEX(booking_id, created_at)` implemented; `old_status`/`new_status` `VARCHAR(30)`; `changed_by` FK `SET NULL` |
| `payments` | **Partially consistent** | Extra `deleted_at`; `status` is an unconstrained `VARCHAR(30)` with an app-level `PaymentStatus` enum (ERD allows VARCHAR, but no check exists) | Missing `INDEX(booking_id, status)`; `transaction_reference` index is **non-unique**; no unique guarantee of one `SUCCESS` payment per booking | `amount`, `currency`, `payment_method`, `paid_at`, `failed_at` match; `booking_id` FK `RESTRICT` |
| `room_inventories` | **Consistent, stronger than ERD** | Extra `deleted_at` | All four documented checks exist: `total_rooms >= 0`, `reserved_rooms >= 0`, `reserved_rooms <= total_rooms`, `price_per_night >= 0` | `UNIQUE(room_type_id, date)` implemented; FK `CASCADE`; `is_closed` present |
| `room_types` | **Partially consistent** | `base_price` property typed `number` while TypeORM returns a decimal **string** (no runtime harm today because booking pricing uses `room_inventories`) | Documented `INDEX(hotel_id, is_active)` is only `INDEX(hotel_id)` | `max_adults`, `max_children`, `total_rooms`, `currency`, `is_active` match |
| `hotels` | **Partially consistent** | ERD column `approved_by` is implemented as `approved_by_id` | Documented `INDEX(partner_id, status)` and `INDEX(status, city)` are absent (no `@Index` on `HotelEntity`) | `status` default `DRAFT`; check-in/out times present |
| `users` | **Partially consistent** | `user_roles` is an implicit join table; the ERD's `assigned_at` column does not exist | No `UNIQUE(user_id, role_id)` declared explicitly (TypeORM creates a composite PK for the join table, which is equivalent) | `email` uniqueness is not declared on the entity, so it depends on the DB/synchronize behavior |
| `roles` | **Partially consistent** | Extra `deleted_at`, `updated_at` from `BaseEntity` | None | `name` uniqueness not declared on the entity |
| `partner_profiles` | **Consistent** | Extra `deleted_at` | `user_id` unique is declared | One-to-one with `users` |
| `refresh_tokens` | **Consistent** | Extra `updated_at` / `deleted_at` | None documented | `token_hash`, `expires_at`, `revoked_at` match |
| `amenities` / `amenity_categories` | **Inconsistent with ERD prose** | ERD §4.3 describes `amenities.name VARCHAR(100) UNIQUE` and `category VARCHAR(50)`; implementation uses `name_en`, `name_vi`, `slug`, `icon`, FK `category_id` | No unique slug constraint on `AmenityEntity` (`CategoryEntity` uses a partial unique index) | Affects hotel filtering (`amenity_ids`) and detail rendering, not booking arithmetic |

### 3.1 Confirmed ERD mismatches (evidence)

1. **Booking code length.** `BookingEntity.booking_code` is `varchar(50)`; ERD says `VARCHAR(30)`. Code generation yields 19 characters (`BK-` + 16 hex), so it currently fits, but the schema contract differs.
2. **Booking status representation.** `BookingEntity.status` uses `{ type: 'enum', enum: BookingStatus }`; ERD says `VARCHAR(30)`. Adding/removing a status requires a PG enum migration rather than a data change.
3. **Status naming conflict.** `about.md` §3.3 documents `PENDING_PAYMENT`; code uses `PENDING`. API clients built from the documentation will send/expect the wrong value.
4. **Missing documented indexes.** `bookings(status, expires_at)` is the index the expiration cron relies on; it is absent. `payments(booking_id, status)` is absent. `hotels(partner_id, status)`, `hotels(status, city)`, and `room_types(hotel_id, is_active)` are absent.
5. **Missing documented CHECKs.** `check_out_date > check_in_date`, `quantity > 0`, and `total_amount >= 0` are enforced only in service code, not in PostgreSQL.
6. **Column naming drift.** `hotels.approved_by` → `approved_by_id`.
7. **Missing inverse relation.** `BookingEntity` has no `status_history` `OneToMany`, although `BookingStatusHistoryEntity` has the `ManyToOne`. Reads work through `historyRepo.find()`, so this is a modelling gap rather than a bug.
8. **`deleted_at` everywhere.** `BaseEntity` adds soft-delete to `bookings`, `booking_items`, `booking_item_nights`, `payments`, and `room_inventories`, none of which document soft delete. No code soft-deletes bookings, items, nights, or payments, so the columns are dead weight and can hide rows from future queries unexpectedly.
9. **Money typing.** Decimal columns are typed `string` in most entities (correct for `pg`), but `RoomEntity.base_price` is typed `number`. Any future arithmetic on it would bypass `money.util.ts`.
10. **Payment status type.** `payments.status` is free-form `VARCHAR(30)` with no enum/check; any string is persistable.

### 3.2 What is genuinely well aligned

- `booking_item_nights` unique key and per-night fields match the ERD exactly.
- `room_inventories` unique key and all numeric checks match the ERD exactly.
- `booking_status_history` shape matches the ERD, including the deliberate omission of `updated_at`/`deleted_at`.
- All monetary columns use `DECIMAL(12,2)`; currency is `CHAR(3)`.
- Foreign keys and cascade choices are sensible: items cascade from bookings, nights cascade from items, inventory cascades from room types but room types are `RESTRICT`-protected by booking items.

---

## 4. Business Workflow Readiness

Workflow steps as defined in the audit brief, with actual behaviour.

| # | Workflow step | Status | Existing implementation | Missing requirements | Priority |
|---|---|---|---|---|---|
| 1 | Search hotels and view room types, capacity, images, pricing | **PARTIAL** | `GET /api/hotels` (`HotelsService.findPublicAll()`), `GET /api/hotels/:slug`, `GET /api/public/hotels/:hotelId/rooms` (`RoomsService.findPublicAll()`), room images via `attachImages()` | No date/guest/room-count/price filter; search does not join inventory; no "available for these dates" hotel list; `QueryHotelDto` has no date fields | P1 |
| 2 | Select room type | **IMPLEMENTED** | `GET /api/public/hotels/:hotelId/rooms/:roomId`; rooms expose `max_adults`, `max_children`, `base_price`, `currency` | — | — |
| 3 | Select check-in / check-out dates | **IMPLEMENTED** | `CreateBookingDto` `@IsCalendarDate`; `BookingsService.getStayDates()` validates format, order, and max 366 nights; check-in cannot be in the past (`checkInInPast`) | — | — |
| 4 | Select rooms, adults, children | **IMPLEMENTED** | `CreateBookingItemDto` `quantity ≥ 1`; `adults ≥ 1`; `children ≥ 0`; booking-level totals must equal item sums (`guestCountMismatch`) | Booking-level `rooms` count is implicit in items | — |
| 5 | Check availability | **PARTIAL** | `GET /api/public/hotels/:hotelId/rooms/:roomId/availability` → `RoomInventoriesService.findPublicAvailability()`; per date returns `has_inventory`, `is_closed`, `available_rooms`, `bookable_rooms` | No aggregate "can these items be booked" check; inclusive-range semantics differ from booking's exclusive checkout; no quote-time revalidation | P1 |
| 6 | Calculate booking price | **PARTIAL** | `BookingsService.create()` computes `subtotal`, `discount_amount = 0.00`, `total_amount` from `room_inventories.price_per_night × quantity`, summed per night and item; `money.util.ts` is decimal-safe | No price quote endpoint; no discounts/coupons; no taxes/fees; `unit_price_snapshot` is first-night price even when nightly rates differ | P1 |
| 7 | Create booking | **IMPLEMENTED** | `POST /api/bookings` → `BookingsService.create()`; validates hotel `APPROVED`, rooms active and belonging to the hotel, currency consistency, occupancy, guest totals; generates `BK-…`; sets `expires_at` | No client idempotency key; booking-code collision surfaces as 500 | P2 |
| 8 | Temporarily reserve inventory | **IMPLEMENTED** | `reserveNight()` → `RoomInventoriesService.reserveRooms()`; `pessimistic_write` lock; rejects closed dates; rejects `reserved + rooms > total`; called for every night; all inside one transaction | No reservation ledger table (reliance on `booking_item_nights` as ledger is adequate) | — |
| 9 | Initiate payment | **MISSING** | `PaymentsService.createAttempt()` exists and enforces `PENDING` status, amount equality, currency equality, single pending attempt | No route, no DTO, no payment method selection, no payment URL/instructions | **P0** |
| 10 | Process payment success/failure callbacks | **MISSING** | `processSuccess()` / `processFailure()` exist; success confirms booking idempotently; failure never cancels | No callback route, no signature verification, no event dedupe table, no provider reference validation | **P0** |
| 11 | Confirm or expire the booking | **PARTIAL** | `applyStatusTransition()` (`PENDING → CONFIRMED`), `expireBookingById()`, `expirePendingBookings()` cron; history recorded | Confirmation is unreachable via HTTP; cron disabled by default; payment after expiry is rejected with no compensation; `COMPLETED` is never reached | **P0** |
| 12 | Cancellation and refunds | **PARTIAL** | `POST /api/bookings/:id/cancel`; only customer; `PENDING|CONFIRMED`; before check-in; releases inventory once; writes history | No cancellation policy, no partner/admin cancellation, no refunds, no refund tracking, no refund gateway, paid bookings keep the money | **P0** |
| 13 | View booking details and history | **IMPLEMENTED** | `GET /api/bookings/:id` returns items, nights, payments, `status_history`; `GET /api/bookings/my` paginated; item/night sub-resources; admin reads | Partner cannot view bookings for own hotels | P1 |

### 4.1 Step 2–4 details (availability semantics)

`BookingsService.getStayDates()` is correct and is the strongest date-handling code in the project:

- Rejects malformed calendar dates via `isValidCalendarDate()`.
- Rejects `checkIn >= checkOut` (`compareCalendarDates(checkIn, checkOut) >= 0`).
- Enumerates at most `MAX_BOOKING_STAY_NIGHTS + 2` dates and rejects anything longer than 366 occupied nights.
- Returns `allDates.slice(0, -1)`, so check-in is included and check-out is excluded exactly as required.

`RoomInventoriesService.findPublicAvailability()` interprets `start_date`/`end_date` **inclusively**. A client asking for a 2026-12-10 → 2026-12-13 stay must query `start=2026-12-10&end=2026-12-12` for nights, but the endpoint will happily return 2026-12-13 as well. The booking endpoint itself is unaffected, but the two APIs use different conventions, which is a client-integration hazard.

### 4.2 Step 5 details (overbooking protection)

- One lock per `(room_type_id, date)` via `RoomInventoriesService.withInventoryLock()` using `lock: { mode: 'pessimistic_write' }`.
- All nights of all items are locked inside the caller's transaction because the `EntityManager` is threaded through `reserveRooms(roomTypeId, date, quantity, manager)`.
- Booking items are sorted by `room_type_id` (`[...dto.items].sort(...)`) so concurrent multi-item bookings acquire locks in the same order, avoiding deadlocks.
- Release also groups by `(room_type_id, date)` and sorts deterministically before calling `releaseRooms()`.
- Missing inventory is treated as unavailable (`NotFoundException` mapped to `BadRequestException` in `reserveNight()`), never fabricated from `base_price`.
- Closed inventory is rejected inside the lock (`inventory.is_closed`).

This satisfies "no overbooking" at the per-night row level, provided every write path goes through `reserveRooms()`. Direct SQL or partner `update()` cannot increase `reserved_rooms` (the DTO never reads it), and `remove()` refuses to delete inventory with reservations.

### 4.3 Step 6 details (pricing)

- Prices come exclusively from `room_inventories.price_per_night` inside the lock; the client cannot submit a price.
- Per-night line: `unit_price = inventory.price_per_night`, `quantity = item.quantity`, `subtotal = multiplyMoney(price, quantity)`.
- Item subtotal is `addMoney(nights.map(...))`, then booking `subtotal` is `addMoney(items)`.
- `discount` is hard-coded `'0.00'`; `total = subtractMoney(subtotal, discount)`.
- `currency` is derived from the rooms and requires all selected rooms to share the same currency.
- `booking_items.room_name_snapshot`, `booking_items.unit_price_snapshot`, and `booking_item_nights.{unit_price, quantity, subtotal}` are persisted, satisfying historical-price preservation (verified by the integration test `keeps historical nightly prices after inventory prices change`).

**Gap:** no quote/preview endpoint means the frontend must duplicate pricing logic or call `POST /bookings` and cancel. `unit_price_snapshot` stores only `nights[0].unit_price`; the authoritative total is the sum of nights, so the field is a display reference, not a true blended rate. This should be documented or changed to a computed average/weighted rate.

### 4.4 Step 7–8 details (atomicity)

`BookingsService.create()` wraps everything in `this.bookingRepo.manager.transaction(async (manager) => { ... })`:

1. Reserve each night for each item (inventory increments).
2. Persist `booking_items` and `booking_item_nights` via `BookingItemsService.createMany(manager, ...)`.
3. Persist the booking.
4. Persist the initial `booking_status_history` row (`recordInitialHistory()`).

A failure at any point rolls back inventory, booking, items, nights, and history together. The integration test `rolls back the whole booking when one night is unavailable` covers this. `RangeError` from money overflow is mapped to `BadRequestException` (`totalTooLarge`).

### 4.5 Step 9–11 details (the blocking gap)

`PaymentsService.createAttempt()`:

- Locks the booking row `pessimistic_write`.
- Requires `booking.status === PENDING`.
- Validates `payment_method` against `PaymentMethod`.
- Requires `isMoney(amount)` and `moneyEquals(amount, booking.total_amount)`.
- Requires currency equality.
- Rejects an existing `SUCCESS` or an existing `PENDING` attempt.
- Inserts a `PENDING` payment.

It is correct as far as it goes, but **nothing calls it**. There is no `POST /bookings/:id/payments`, no `CreatePaymentDto`, no `payment_url`, no provider session, and no `CASH` confirmation workflow. `PaymentsController` (`src/modules/payments/payments.controller.ts`) only exposes `GET bookings/:bookingId/payments` and `GET payments/:id`.

`processSuccess()` is genuinely idempotent for the same payment: it locks the payment, returns early if already `SUCCESS`, checks transaction-reference conflicts, verifies amount/currency when supplied, rejects `CANCELLED`/`EXPIRED`/`COMPLETED` bookings, blocks a second successful payment for an already-`CONFIRMED` booking, then calls `BookingsService.applyStatusTransition(... CONFIRMED ...)` and sets `payment.status = SUCCESS`, `paid_at`. `processFailure()` marks `FAILED` and never cancels the booking. Both are only reachable from tests.

### 4.6 Step 12 details (cancellation)

`BookingsService.cancel()`:

- Requires `CUSTOMER`.
- Locks the booking.
- 404s if the booking is not owned (no information leak).
- Allows only `PENDING` or `CONFIRMED`.
- Rejects cancellation after check-in.
- Releases inventory from persisted nights (`releaseBookingInventory()`), then transitions to `CANCELLED` with history note `Booking cancelled by customer`.
- Release happens before the status change in the same transaction, so a release failure rolls back the status change.

There is **no cancellation policy** (free cancellation is allowed until the check-in date regardless of rate plan), **no partner/admin cancellation**, **no refund**, and **no penalty calculation**. A `CONFIRMED` booking with a `SUCCESS` payment can be cancelled, inventory restored, and the customer's money retained with `PaymentStatus.SUCCESS`.

---

## 5. API Coverage

### 5.1 Capability matrix

| API capability | Status | Endpoint / method | Evidence | Missing |
|---|---|---|---|---|
| Hotel search | **PARTIAL** | `GET /api/hotels` → `PublicHotelsController.findAll` → `HotelsService.findPublicAll()` | Filters: keyword, city, district, hotel_type, star_rating, `amenity_ids`; sorts by name/city/star/type/dates | No dates, guests, rooms, price range, or availability filter |
| Hotel details | **IMPLEMENTED** | `GET /api/hotels/:slug`, `GET /api/hotels/:slug/amenities` | `HotelsService.findPublicOne()`, `findPublicAmenities()` | — |
| Room types | **IMPLEMENTED** | `GET /api/public/hotels/:hotelId/rooms`, `.../rooms/:roomId` | `RoomsService.findPublicAll()`, `findPublicOne()` | — |
| Availability | **PARTIAL** | `GET /api/public/hotels/:hotelId/rooms/:roomId/availability?start_date&end_date` | `RoomInventoriesService.findPublicAvailability()` | Inclusive range vs exclusive checkout; no multi-room/multi-item availability check |
| Price quote | **MISSING** | — | Pricing exists only inside `BookingsService.create()` | `POST /bookings/quote` or equivalent read-only calculator |
| Create booking | **IMPLEMENTED** | `POST /api/bookings` | `BookingsService.create()` | Client idempotency key |
| Booking details | **IMPLEMENTED** | `GET /api/bookings/:id` | `BookingsService.findOne()` + `BookingResponseDto` | — |
| My bookings | **IMPLEMENTED** | `GET /api/bookings/my` | `BookingsService.findMyBookings()` | — |
| Cancel booking | **PARTIAL** | `POST /api/bookings/:id/cancel` | `BookingsService.cancel()` | Policy evaluation, partner/admin cancel, refund |
| Create payment | **MISSING** | — | `PaymentsService.createAttempt()` unexposed | Route, DTO, payment URL/instructions |
| Payment callback | **MISSING** | — | `processSuccess()` / `processFailure()` unexposed | Route, signature verification, event dedupe |
| Payment status | **IMPLEMENTED (read-only)** | `GET /api/bookings/:bookingId/payments`, `GET /api/payments/:id` | `PaymentsService.findForBooking()`, `findOne()` | No customer-initiated refresh from provider |
| Booking history | **IMPLEMENTED (read)** | Included in `GET /api/bookings/:id`; also `GET /api/bookings/:bookingId/items/:itemId/nights` | `BookingStatusHistoryResponseDto` | No partner/admin history endpoint separate from details |
| Refund | **MISSING** | — | `PaymentStatus.REFUNDED` unused | Table, route, service, gateway integration |
| Booking completion | **MISSING** | — | `ALLOWED_TRANSITIONS[CONFIRMED]` includes `COMPLETED` | Job/endpoint to complete after checkout |
| Partner bookings | **MISSING** | — | No controller/service method | `PAR-11`, `PAR-12`, `PAR-13` |
| Admin booking transitions | **MISSING** | — | `AdminBookingsController` has only `GET` | Admin cancel/complete/force-confirm |

### 5.2 Complete list of booking/payment routes that exist

```
POST /api/bookings
GET  /api/bookings/my
GET  /api/bookings/:id
POST /api/bookings/:id/cancel
GET  /api/bookings/:bookingId/items
GET  /api/bookings/:bookingId/items/:itemId
GET  /api/bookings/:bookingId/items/:itemId/nights
GET  /api/bookings/:bookingId/payments
GET  /api/payments/:id
GET  /api/admin/bookings
GET  /api/admin/bookings/:id
```

### 5.3 Routes that must be added

```
POST /api/bookings/quote                     # or GET /api/bookings/quote
POST /api/bookings/:id/payments              # initiate attempt, return payment URL/instructions
GET  /api/bookings/:id/payments/:paymentId   # optional; current GETs cover reads
POST /api/payments/:provider/callback        # public + signature-verified, raw body
POST /api/payments/:provider/return          # optional browser return
POST /api/bookings/:id/refunds               # or POST /api/payments/:id/refunds
GET  /api/bookings/:id/refunds
POST /api/partner/bookings/:id/cancel
GET  /api/partner/hotels/:hotelId/bookings
GET  /api/partner/bookings/:id
PATCH /api/partner/bookings/:id/status       # only permitted transitions
POST /api/admin/bookings/:id/cancel
POST /api/admin/bookings/:id/complete
```

---

## 6. Critical Risks

**Counts: 4 CRITICAL, 7 HIGH, 11 MEDIUM, 8 LOW.**

### 6.1 CRITICAL

#### C1 — No payment initiation endpoint; bookings can never be paid

- **Affected files:** `src/modules/payments/payments.controller.ts`, `src/modules/payments/payments.service.ts` (`createAttempt()`), `src/modules/bookings/dto/booking-response.dto.ts`.
- **Failure scenario:** Customer calls `POST /api/bookings`, receives a `PENDING` booking, and has no route to create a payment attempt or obtain payment instructions. Frontend cannot render a payment step.
- **Business impact:** The "Must" feature CUS-11 (Mock Payment) and the entire OTA conversion path are impossible. Every booking expires or holds inventory indefinitely.
- **Recommended solution:** Add `CreatePaymentDto` (`payment_method`), `POST /api/bookings/:id/payments` calling a new `PaymentAttemptsService.initiate(bookingId, requester, dto)` that:
  1. Authorizes ownership and `CUSTOMER` role.
  2. Calls `PaymentsService.createAttempt()` inside a transaction.
  3. Calls the provider adapter to create a session and returns `{ payment_id, status, payment_url | instructions, expires_at }`.
  4. Persists `provider_reference` and `payment_url_expires_at` on `payments`.
- **Acceptance:** A customer can create exactly one active attempt per booking; amount/currency come from the booking; duplicate calls return `409`; no amount is accepted from the client.

#### C2 — No payment callback/webhook endpoint; success/failure never reaches the system

- **Affected files:** `src/modules/payments/payments.controller.ts`, `src/modules/payments/payments.service.ts` (`processSuccess()`, `processFailure()`), `src/main.ts` (raw-body support).
- **Failure scenario:** Even if C1 were fixed and a gateway issued a payment URL, the provider's success notification has no endpoint to hit. `processSuccess()` is unreachable; bookings stay `PENDING` until expiration while money is captured.
- **Business impact:** No confirmed bookings, no revenue recognition, no reconciliation. Customers pay and lose the reservation.
- **Recommended solution:** Add `POST /api/payments/:provider/callback` (and optional `/return`) marked `@Public()`, with:
  - Raw body capture (`NestFactory.create(AppModule, { rawBody: true })` or body parser configuration).
  - Signature/HMAC verification with a provider secret from config; reject with `401` on mismatch.
  - A `payment_events` dedupe table keyed by `(provider, provider_event_id)`.
  - Mapping to `processSuccess()`/`processFailure()` by `transaction_reference`.
  - Always return `200` for already-processed events so the provider stops retrying.
- **Acceptance:** Duplicate callbacks are no-ops; invalid signatures are rejected; amount/currency mismatch is rejected and alerted; success transitions `PENDING → CONFIRMED` with history.

#### C3 — No refund capability; cancelling a paid booking retains the money

- **Affected files:** `src/modules/bookings/bookings.service.ts` (`cancel()`), `src/modules/payments/payments.service.ts` (no `refund()`), `src/common/enums/payment.enum.ts` (`REFUNDED` unused), `src/modules/payments/entities/payment.entity.ts`.
- **Failure scenario:** A `CONFIRMED` booking with `payment.status = SUCCESS` is cancelled by the customer. `cancel()` releases inventory, sets `booking.status = CANCELLED`, writes history, and returns `200`. The payment remains `SUCCESS` forever. No refund record exists, no provider refund is issued, and no operator can see what is owed.
- **Business impact:** Direct financial liability and chargeback exposure. The platform silently keeps customer funds for cancelled reservations.
- **Recommended solution:** Introduce a refund domain (see §7): `refunds` table, `RefundsService.request()/process()`, `PaymentProvider.refund()`, `payments.status → REFUNDED`, `bookings.refunded_at`/`refund_amount`, and a `REFUND_PENDING`/`REFUNDED` booking-adjacent state or refund status on the booking response. `cancel()` must compute the refundable amount from a cancellation policy and create a refund request in the same transaction as the cancellation.
- **Acceptance:** Cancelling a paid booking creates exactly one refund record, transitions the payment to `REFUNDED` only after provider confirmation, and is idempotent under retries.

#### C4 — No payment provider integration or abstraction

- **Affected files:** `src/modules/payments/*`, `src/common/enums/payment.enum.ts`.
- **Failure scenario:** `PaymentMethod` contains only `MOCK` and `CASH`. There is no interface, no adapter, no HTTP client, no sandbox credentials, no webhook secret, and no provider reference field on `payments` beyond `transaction_reference`.
- **Business impact:** Even with routes added, there is nothing to talk to; payment cannot be verified, refunded, or reconciled.
- **Recommended solution:** Define `PaymentProvider` (`createSession`, `verifyWebhook`, `refund`, `getStatus`) with a `MockPaymentProvider` for development and one real adapter (VNPay/MoMo/Stripe) behind config. Register via a token (`PAYMENT_PROVIDER`) and a factory keyed by `PAYMENTS_PROVIDER`. Persist `provider`, `provider_reference`, `provider_status`, and `payment_url` on `payments`.
- **Acceptance:** Switching providers requires config only; the mock provider can drive the full flow in e2e tests; real provider secrets are read from env and never logged.

### 6.2 HIGH

#### H1 — Payment after booking expiration is rejected without compensation

- **Affected files:** `src/modules/payments/payments.service.ts` (`processSuccess()`), `src/modules/bookings/bookings.service.ts` (`expireBookingById()`).
- **Failure scenario:** A customer pays at minute 15:01 while the cron already marked the booking `EXPIRED`. `processSuccess()` sees `booking.status === EXPIRED` and throws `errors.payment.bookingNotConfirmable`. The payment stays `PENDING`, the gateway keeps retrying, inventory has already been released and may be resold.
- **Business impact:** Captured money with no room and no refund; repeated webhook retries; reconciliation breakage.
- **Recommended solution:** Detect paid-but-expired in the callback handler, mark the payment `SUCCESS` for audit, and immediately create an automatic refund request (or re-acquire inventory atomically if still available, then confirm). Never leave a captured payment in `PENDING`.
- **Acceptance:** A success callback on an expired booking always results in either a confirmed booking or a refund record in the same transaction; no `PENDING` payment remains.

#### H2 — Duplicate pending payment attempts are possible under concurrency

- **Affected files:** `src/modules/payments/payments.service.ts` (`createAttempt()`), `src/modules/payments/entities/payment.entity.ts`.
- **Failure scenario:** Two simultaneous `createAttempt()` calls both run `findOne({ booking_id, status: PENDING })`, both see none, and both insert. There is no unique constraint on `(booking_id)` filtered to `PENDING`, and no idempotency key. Two payment sessions are created for one booking; if both are paid, the second success throws `alreadySucceeded` while the second payment remains `PENDING` with captured funds.
- **Business impact:** Double charge, orphan payments, support burden.
- **Recommended solution:** Add a partial unique index `UNIQUE (booking_id) WHERE status = 'PENDING'` and a client `Idempotency-Key` stored in a `payment_idempotency` table or on `payments`. Serialize attempt creation with the booking row lock (already taken) plus the unique index as the hard guarantee.
- **Acceptance:** Concurrent initiation returns one `201` and one `409`; retrying the same idempotency key returns the same payment.

#### H3 — Hotel search cannot answer "what is available for these dates and guests?"

- **Affected files:** `src/modules/hotels/dto/query-hotel.dto.ts`, `src/modules/hotels/hotels.service.ts` (`findPublicAll()`), `src/modules/rooms/rooms.service.ts` (`findPublicAll()`), `src/modules/room-inventories/*`.
- **Failure scenario:** CUS-02/03/04/08 require destination + dates + guests + rooms. `GET /api/hotels` only filters hotel attributes. A customer must fetch every hotel, then every room type, then every availability range — N+1 requests with no server-side guarantee that the selected combination is bookable.
- **Business impact:** The primary discovery journey is not implementable efficiently; clients will reimplement availability logic and can show rooms that cannot be booked.
- **Recommended solution:** Add `GET /api/hotels/search?city&check_in&check_out&adults&children&rooms&min_price&max_price` backed by a single query joining `room_inventories` and aggregating per hotel: every night must have `is_closed = false` and `total_rooms - reserved_rooms >= requested_rooms`, and `max_adults * rooms >= adults`, `max_children * rooms >= children`.
- **Acceptance:** A hotel appears only if at least one active room type can host the full stay and occupancy; missing inventory excludes it; result includes `min_price_per_night` and `total_price`.

#### H4 — No partner or admin booking management; lifecycle cannot be operated

- **Affected files:** `src/modules/bookings/admin-bookings.controller.ts`, `src/modules/bookings/bookings.service.ts` (`adminFindAll()`, `adminFindOne()`).
- **Failure scenario:** Partners (`PAR-11`, `PAR-12`, `PAR-13`) have no way to list or view reservations for their hotels, nor to cancel or update statuses. Admins (`ADM-09`) can only read. `ALLOWED_TRANSITIONS` permits `CONFIRMED → COMPLETED`, but no code path performs it, so bookings remain `CONFIRMED` after checkout forever.
- **Business impact:** Hotels cannot see arrivals, cannot manage no-shows, and reporting is wrong. This blocks real operations even if payment were fixed.
- **Recommended solution:** Add `PartnerBookingsController` under `/api/partner/...` that resolves the partner via `PartnerEntity.user_id`, restricts to bookings whose items join `room_types.hotel_id` ∈ partner's hotels (404 otherwise), and permits a whitelisted subset of transitions. Add admin transition routes and a `@Cron` completion job that sets `CONFIRMED → COMPLETED` after `check_out_date`.
- **Acceptance:** Partner A gets 404 for Partner B's booking; admin can cancel/complete; a nightly job completes past-checkout confirmed bookings with history rows.

#### H5 — Schema is only created by `synchronize`; documented constraints and indexes are absent

- **Affected files:** `src/app.module.ts` (`synchronize: NODE_ENV === 'development'`), `src/database/data-source.ts`, entity files listed in §3.
- **Failure scenario:** In production (`NODE_ENV != development`), no schema is created and no migrations exist, so the app cannot start against an empty database. In development, `synchronize` does not create the documented `check_out_date > check_in_date`, `quantity > 0`, `total_amount >= 0` checks, and omits `bookings(status, expires_at)` and `payments(booking_id, status)` indexes.
- **Business impact:** Undeployable schema; slow expiration scans; invalid rows possible through any future non-service write; behavior differs between environments.
- **Recommended solution:** Introduce TypeORM migrations, set `synchronize: false`, add the CHECK constraints and indexes from `note-v1.md` §6 plus the payment uniqueness indexes, and require `migration:run` in deployment.
- **Acceptance:** `migration:run` on an empty database produces a schema matching the ERD; `synchronize: false` boots; constraint-violation tests pass.

#### H6 — Payment success does not always verify amount/currency

- **Affected files:** `src/modules/payments/payments.service.ts` (`processSuccess()`).
- **Failure scenario:** `input.amount` and `input.currency` are optional. If the callback handler omits them (or a future adapter passes `{}`), `processSuccess()` skips verification and confirms the booking. `createAttempt()` validates the amount, but the callback is the trust boundary.
- **Business impact:** A tampered or partial provider notification could confirm a booking without matching funds; underpayment is accepted.
- **Recommended solution:** Make `amount` and `currency` mandatory in the verified callback DTO, and compare against `payment.amount` **and** `booking.total_amount` (both must match) plus the provider's reported amount.
- **Acceptance:** Missing amount/currency is rejected with `400`; mismatch never transitions the booking and raises an alert/event.

#### H7 — Cancellation ignores all policy; free cancellation until check-in

- **Affected files:** `src/modules/bookings/bookings.service.ts` (`cancel()`), `src/modules/hotels/entities/hotel.entity.ts`, `src/modules/rooms/entities/room.entity.ts`.
- **Failure scenario:** Any customer can cancel any `PENDING` or `CONFIRMED` booking at any time before check-in, with a full inventory release and (once refunds exist) likely a full refund. There is no rate-plan, non-refundable, or penalty concept; partners cannot override.
- **Business impact:** Revenue leakage and abuse; hotels cannot enforce their cancellation terms; CUS-15 "Cancel according to policy" is unmet.
- **Recommended solution:** Add cancellation policy fields (on hotel or room type, snapshotted onto the booking at creation) such as `free_cancel_until_days`, `penalty_percent`, `non_refundable`. Evaluate eligibility and refundable amount in `cancel()`; persist a `cancellation_policy_snapshot` and `refund_amount`.
- **Acceptance:** A non-refundable booking cancels with zero refund; a free-cancel booking before the deadline refunds 100%; policy is snapshotted so later edits do not change existing bookings.

### 6.3 MEDIUM

| ID | Issue | Affected files | Impact / fix |
|---|---|---|---|
| M1 | Expiration cron is disabled by default (`ENABLE_CRON=false`) | `.env.example`, `src/modules/bookings/bookings.service.ts` | Pending bookings hold inventory forever in default config. Default to true in dev or add a startup warning; document the requirement. |
| M2 | Discounts are hard-coded to `0.00` | `src/modules/bookings/bookings.service.ts` (`create()`) | `discount_amount` is dead data. Add coupon/promotion or document it as out of scope. |
| M3 | No price quote API | `src/modules/bookings/*` | Clients must duplicate pricing or create+cancel. Add read-only `quote()`. |
| M4 | `unit_price_snapshot` is first-night price | `src/modules/bookings/bookings.service.ts` | Ambiguous for variable nightly rates. Document as reference-only or store `average_nightly_rate`. |
| M5 | Booking-code collision and unique violation return 500 | `createUniqueBookingCode()` | Catch PG `23505` and retry/return `409`. |
| M6 | No client idempotency key for booking creation | `BookingsController.create` | Retried requests can create duplicate bookings holding inventory. Add `Idempotency-Key`. |
| M7 | Booking-level `completed_at`/status completion missing | `BookingEntity`, `BookingsService` | Add job and timestamp; `COMPLETED` is otherwise unreachable. |
| M8 | `payments.status` unconstrained VARCHAR | `PaymentEntity` | Add CHECK or PG enum; prevents typos and invalid states. |
| M9 | No rate limiting / pending-booking cap per customer | `BookingsController`, `app.module.ts` | A user can create many holds and exhaust inventory for 15 minutes. Add `@nestjs/throttler` and/or a max-active-PENDING rule. |
| M10 | Public availability range is inclusive while checkout is exclusive | `QueryPublicAvailabilityDto`, `PublicRoomAvailabilityController` | Client off-by-one risk. Rename to `check_in_date`/`check_out_date` or document explicitly. |
| M11 | No partner/admin cancellation or refund visibility | `admin-bookings.controller.ts` | Operational blindness; covered by H4/C3. |
| M12 | ERD says `PENDING_PAYMENT`, code says `PENDING` | `about.md` §3.3, `booking.enum.ts` | API contract mismatch. Align docs or enum. |

### 6.4 LOW

| ID | Issue | Affected files |
|---|---|---|
| L1 | `@nestjs/bullmq` and `bullmq` installed but unused | `package.json` |
| L2 | `bookings` and related entities add unused `deleted_at` columns | `src/common/entities/base.entity.ts` |
| L3 | `BookingEntity` lacks inverse `status_history` relation | `booking.entity.ts` |
| L4 | `hotels.approved_by` named `approved_by_id` | `hotel.entity.ts` |
| L5 | `RoomEntity.base_price` typed `number` for a decimal string | `room.entity.ts` |
| L6 | `RolesGuard` uses any-of semantics; a user with `CUSTOMER` + `ADMIN` can use customer routes | `roles.guard.ts` (acceptable, but document) |
| L7 | `BookingItemsController` / `BookingItemNightsController` expose nested read routes that duplicate booking details | controllers |
| L8 | `ObserveModule` is commented out; no telemetry for booking/payment failures | `src/app.module.ts` |

### 6.5 Concurrency scenario analysis

| Race | Current behaviour | Guarantee |
|---|---|---|
| Two customers book the last room | Both call `reserveRooms()`; `pessimistic_write` serializes; second sees `reserved + requested > total` and fails; transaction rolls back | **Guaranteed no overbooking** per `(room_type, date)` |
| Multiple booking items in one booking | Items sorted by `room_type_id`; all nights locked in one transaction; any failure rolls back everything | **Atomic** |
| Booking creation fails halfway | Single transaction covers inventory + booking + items + nights + history | **Atomic** (`rolls back the whole booking…` test) |
| Duplicate payment callbacks (same payment) | Payment row locked; early return if `SUCCESS`; reference conflict check | **Idempotent** |
| Two expiration workers process one booking | Both lock booking; second sees not-`PENDING` and returns `false` | **Idempotent** |
| Inventory released twice | Release derives from persisted nights and only runs inside a status transition guarded by row lock | **Exactly once** |
| Cancellation during payment processing | Both lock the booking row; one wins. If cancel wins, `processSuccess()` rejects with `bookingNotConfirmable` | State consistent, but **money may be captured with no refund** (C3/H1) |
| Payment success after expiration | Expiration wins release; `processSuccess()` rejects; payment stays `PENDING` | **Not compensated** (H1) |
| Two `createAttempt()` calls | Both may pass the `PENDING` existence check; no unique index | **Not idempotent** (H2) |
| Two different payments succeed for one booking | First confirms; second sees `CONFIRMED` + another `SUCCESS` and conflicts | No double confirmation, but **second payment orphaned** (H2) |

---

## 7. Missing Database Design

Only additions with a concrete business purpose are listed.

### 7.1 `refunds` (new table — required for C3)

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | UUID | PK | |
| `payment_id` | UUID | FK → `payments.id`, `RESTRICT` | Which capture is being reversed |
| `booking_id` | UUID | FK → `bookings.id`, `RESTRICT`, indexed | Fast lookup per booking |
| `amount` | DECIMAL(12,2) | NOT NULL, `> 0` | Refundable amount (may be partial) |
| `currency` | CHAR(3) | NOT NULL | Must equal payment currency |
| `status` | VARCHAR(30) | NOT NULL, check in (`PENDING`,`SUCCEEDED`,`FAILED`,`CANCELLED`) | Refund lifecycle |
| `reason` | TEXT | NULL | Customer/partner/admin reason |
| `requested_by` | UUID | FK → `users.id`, `SET NULL` | Audit |
| `provider_refund_reference` | VARCHAR(255) | NULL, unique when not null | Reconciliation |
| `processed_at` | TIMESTAMPTZ | NULL | Completion time |
| `created_at` / `updated_at` | TIMESTAMPTZ | NOT NULL | Audit |

Indexes: `INDEX(booking_id)`, `INDEX(payment_id)`, `INDEX(status, created_at)`. Business rule: total refunded per payment must not exceed `payments.amount`.

### 7.2 `payment_events` (new table — required for C2)

| Column | Type | Constraints | Purpose |
|---|---|---|---|
| `id` | UUID | PK | |
| `provider` | VARCHAR(50) | NOT NULL | e.g. `VNPAY`, `MOCK` |
| `provider_event_id` | VARCHAR(255) | NOT NULL | Provider's notification id |
| `payment_id` | UUID | FK → `payments.id`, `SET NULL`, indexed | Linked attempt |
| `event_type` | VARCHAR(50) | NOT NULL | `PAYMENT_SUCCESS`, `PAYMENT_FAILED`, `REFUND` |
| `payload_hash` | VARCHAR(64) | NOT NULL | Detect payload tampering/replay |
| `processed_at` | TIMESTAMPTZ | NULL | Null means in-flight/failed |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

Constraint: `UNIQUE(provider, provider_event_id)`. This is the durable idempotency boundary; `processSuccess()` alone is idempotent per payment but cannot dedupe distinct provider events.

### 7.3 `payments` additions

| Column | Type | Purpose |
|---|---|---|
| `provider` | VARCHAR(50) NOT NULL DEFAULT 'MOCK' | Which adapter created the attempt |
| `provider_reference` | VARCHAR(255) NULL | Provider session/order id |
| `provider_status` | VARCHAR(50) NULL | Raw provider state for reconciliation |
| `payment_url` | TEXT NULL | Redirect URL for hosted checkout |
| `payment_url_expires_at` | TIMESTAMPTZ NULL | Session TTL |
| `idempotency_key` | VARCHAR(100) NULL | Client retry key |

Constraints:
- `UNIQUE (booking_id) WHERE status = 'PENDING'` — one active attempt (H2).
- `UNIQUE (transaction_reference) WHERE transaction_reference IS NOT NULL` — prevents duplicate provider references (currently only an application check).
- `INDEX (booking_id, status)` — documented in ERD §6.
- `CHECK (amount > 0)`.

### 7.4 `bookings` additions

| Change | Purpose |
|---|---|
| `INDEX (status, expires_at)` | Expiration cron performance (documented, missing) |
| `INDEX (customer_id, created_at)` | "My bookings" default sort (documented, missing) |
| `CHECK (check_out_date > check_in_date)` | Defence in depth beyond service validation |
| `CHECK (total_amount >= 0)` | Documented |
| `completed_at TIMESTAMPTZ NULL` | Completion lifecycle (H4/M7) |
| `cancellation_policy_snapshot JSONB NULL` | Freeze policy at booking time (H7) |
| `refund_amount DECIMAL(12,2) DEFAULT 0` | Booking-level refund summary (optional if derived from `refunds`) |

### 7.5 `booking_items` / `booking_item_nights`

- `CHECK (quantity > 0)` on both.
- `CHECK (unit_price_snapshot >= 0)`, `CHECK (subtotal >= 0)` on `booking_items`; `CHECK (unit_price >= 0)`, `CHECK (subtotal >= 0)` on `booking_item_nights`.
- Optional `average_nightly_rate DECIMAL(12,2)` if clients need a single rate display (M4).

### 7.6 Cancellation policy

Either:
- `hotels.cancellation_policy` JSONB, or
- `room_types.free_cancel_until_days SMALLINT`, `room_types.penalty_percent SMALLINT`, `room_types.is_non_refundable BOOLEAN`.

The chosen policy must be **snapshotted** onto the booking to keep existing reservations stable when a partner edits the policy. Add `bookings.cancellation_policy_snapshot JSONB`.

### 7.7 `hotels` / `room_types` index and naming fixes

- `INDEX (partner_id, status)` and `INDEX (status, city)` on `hotels`.
- `INDEX (hotel_id, is_active)` on `room_types`.
- Rename `approved_by_id` → `approved_by` (or update the ERD; pick one and enforce it).
- Declare `users.email` unique and `roles.name` unique explicitly.

### 7.8 `user_roles.assigned_at`

The ERD documents `assigned_at`; the implicit TypeORM join table lacks it. If role-assignment audit is required, promote `user_roles` to an explicit entity with `assigned_at`. Otherwise update the ERD to remove the column.

### 7.9 Not recommended

- A separate reservation/ledger table is **not required** today: `booking_item_nights` plus row-level locks and the status transition guard already provide exactly-once release. Add one only if partial releases or partner-side manual reservations become a requirement.
- A separate `booking_prices` table is unnecessary; `booking_items` + `booking_item_nights` satisfy the snapshot requirement.

---

## 8. Recommended Implementation Roadmap

Phases are dependency-ordered. Each phase must leave the app bootable and the existing booking tests green.

### Phase 0 — Schema governance and ERD alignment (blocking)

- **Files:** `src/database/migrations/*`, `src/database/data-source.ts`, `package.json` (`migration:generate`, `migration:run`, `migration:revert`), entity files in §3, `src/app.module.ts`.
- **Dependencies:** none.
- **Work:**
  1. Generate an initial migration from the current entities.
  2. Set `synchronize: false` in all environments.
  3. Add documented CHECKs (`check_out_date > check_in_date`, `quantity > 0`, `total_amount >= 0`) and indexes (`bookings(status, expires_at)`, `bookings(customer_id, created_at)`, `payments(booking_id, status)`, `hotels(partner_id, status)`, `hotels(status, city)`, `room_types(hotel_id, is_active)`).
  4. Add `payments` unique constraints (§7.3) and `refunds`/`payment_events` tables (§7.1, §7.2).
  5. Decide `bookings.status` representation (PG enum vs VARCHAR) and align the docs' `PENDING_PAYMENT` naming.
- **Acceptance:** A fresh database migrates to the ERD; `synchronize: false` boots; constraint tests fail on invalid direct inserts.
- **Tests:** Migration up/down; constraint tests; existing unit suite.

### Phase 1 — Availability search and quote

- **Files:** `src/modules/hotels/dto/query-hotel.dto.ts` (new `SearchHotelsDto`), `src/modules/hotels/hotels.service.ts` (`searchAvailable()`), `src/modules/room-inventories/room-inventories.service.ts` (reusable `assertAvailability()` / `quoteStay()`), new `src/modules/bookings/dto/quote-booking.dto.ts`, `BookingsService.quote()`.
- **Dependencies:** Phase 0.
- **Work:**
  1. Implement a single availability predicate: for every night, `has_inventory && !is_closed && total_rooms - reserved_rooms >= requested_rooms`.
  2. Add hotel search with city, dates, guests, rooms, price, star, amenities.
  3. Add `POST /api/bookings/quote` that returns per-night breakdown, item subtotals, subtotal, discount, total, currency, and whether the stay is bookable.
  4. Reuse the exact pricing code path so quote and create cannot diverge.
- **Acceptance:** Quote total equals the created booking total for identical input; a hotel/room appears only if the full stay is bookable; no writes occur.
- **Tests:** Quote vs create equality; missing/closed/insufficient inventory; occupancy mismatch; date boundaries (check-in included, check-out excluded).

### Phase 2 — Payment abstraction and initiation

- **Files:** new `src/modules/payments/providers/payment-provider.interface.ts`, `mock-payment.provider.ts`, `payment-provider.factory.ts`; `src/modules/payments/dto/create-payment.dto.ts`; `payments.controller.ts`; `payments.service.ts`; `src/common/enums/payment.enum.ts`; `src/app.module.ts` wiring.
- **Dependencies:** Phase 0 (payments uniqueness), Phase 1 (quote optional but recommended).
- **Work:**
  1. Define `PaymentProvider` with `createSession`, `verifyWebhook`, `refund`, `getStatus`.
  2. Implement `MockPaymentProvider` that returns a deterministic payment URL/instructions and can emit signed callbacks.
  3. Add `POST /api/bookings/:id/payments` → `PaymentAttemptsService.initiate()`.
  4. Enforce ownership, `CUSTOMER`, `PENDING` booking, amount = booking total, currency equality, one active attempt, and `Idempotency-Key` handling.
  5. Return `payment_id`, `status`, `payment_url`/instructions, `expires_at`.
- **Acceptance:** A customer can initiate payment and receive a URL; duplicate initiation returns `409`; concurrent initiation yields one success; the client cannot set the amount.
- **Tests:** Unit for provider factory and attempt rules; integration for concurrent initiation; e2e for the HTTP route.

### Phase 3 — Callback processing and confirmation

- **Files:** `src/modules/payments/payments.controller.ts` (public callback), new `dto/payment-callback.dto.ts`, `payments.service.ts` (`handleCallback()`), `src/main.ts` (raw body), `payment_events` usage.
- **Dependencies:** Phase 2.
- **Work:**
  1. Enable raw body capture and expose `POST /api/payments/:provider/callback` with `@Public()`.
  2. Verify the signature/secret before parsing business fields.
  3. Dedupe by `(provider, provider_event_id)` and payload hash.
  4. Require `amount` and `currency`; verify against both `payments.amount` and `bookings.total_amount`.
  5. Map success/failure to `processSuccess()`/`processFailure()` inside one transaction; return `200` for already-processed events.
  6. Add structured logs/metrics for rejected signatures and mismatches.
- **Acceptance:** Valid success confirms exactly once; duplicate events are no-ops; invalid signature `401`; amount mismatch `400` with no state change.
- **Tests:** Replay, tampered amount, tampered signature, out-of-order failure-after-success, concurrent duplicate callbacks.

### Phase 4 — Expiration, confirmation and completion hardening

- **Files:** `src/modules/bookings/bookings.service.ts` (`expireBookingById()`, `expirePendingBookings()`, new completion cron), `src/modules/payments/payments.service.ts` (`processSuccess()` expiry handling), `booking.constants.ts`.
- **Dependencies:** Phase 3.
- **Work:**
  1. In the callback, handle paid-but-expired: auto-refund or atomically re-acquire inventory and confirm.
  2. Check `expires_at` in `processSuccess()`; define the policy explicitly.
  3. Add a completion job for `CONFIRMED` bookings past `check_out_date` (`CONFIRMED → COMPLETED`, `completed_at`).
  4. Make `ENABLE_CRON` default to enabled in development and document production requirements.
  5. Consider a distributed lock or BullMQ repeatable job if running multiple instances (not required for correctness today because of row locks, but avoids duplicate work).
- **Acceptance:** No captured payment remains `PENDING` after a callback; expired unpaid bookings always release inventory once; confirmed bookings reach `COMPLETED` after checkout.
- **Tests:** Expiry vs payment race, double expiry, completion job, cron-disabled behaviour.

### Phase 5 — Refunds and cancellation policy

- **Files:** new `src/modules/refunds/*` (entity, service, controller, DTOs), `payments.service.ts` (`refund()`), provider `refund()`, `bookings.service.ts` (`cancel()`), `hotel.entity.ts` / `room.entity.ts` policy fields, `booking.entity.ts` snapshot field.
- **Dependencies:** Phase 3 (needs confirmed payments), Phase 0 (`refunds` table).
- **Work:**
  1. Snapshot the cancellation policy on booking creation.
  2. In `cancel()`, compute the refundable amount and create a `refunds` row in the cancellation transaction.
  3. Call the provider refund; update `refunds.status` and `payments.status = REFUNDED` only on confirmation.
  4. Expose `POST /api/bookings/:id/refunds` (admin/partner only where applicable) and `GET` refund status.
  5. Make refund processing idempotent with a provider reference and row lock.
- **Acceptance:** Cancelling a paid booking produces exactly one refund; non-refundable bookings refund zero; retries do not double-refund; inventory is released exactly once.
- **Tests:** Full refund, partial refund, provider failure, duplicate refund request, cancel-during-payment race.

### Phase 6 — Partner and admin booking APIs

- **Files:** new `src/modules/bookings/partner-bookings.controller.ts`, `bookings.service.ts` (`partnerFindAll()`, `partnerFindOne()`, `partnerCancel()`, `changeStatus()`), `admin-bookings.controller.ts` (transitions).
- **Dependencies:** Phase 0 (indexes), Phase 5 (cancellation semantics).
- **Work:**
  1. Resolve partner → owned hotel ids; scope every query; return `404` for other partners' bookings.
  2. Permit `PENDING/CONFIRMED → CANCELLED` for partners with policy enforcement, and admin `CANCELLED`/`COMPLETED`.
  3. Reuse `applyStatusTransition()` for history.
  4. Add `hotel_id` / `partner_id` filters to admin lists.
- **Acceptance:** Partner A cannot read or mutate Partner B's booking; all transitions write history; refunds follow partner cancellations.
- **Tests:** Cross-tenant IDOR tests, transition matrix tests, permission tests for all three roles.

### Phase 7 — API hardening and observability

- **Files:** `src/app.module.ts` (`ThrottlerModule`), `bookings.controller.ts`, `payments.controller.ts`, `src/common/*`.
- **Dependencies:** Phases 2–6.
- **Work:**
  1. Rate-limit booking creation and payment initiation.
  2. Cap active `PENDING` bookings per customer.
  3. Add payment/refund failure alerts (Observe or logs).
  4. Ensure no secrets or full callback payloads are logged.
- **Acceptance:** Abuse limits enforced; failures visible; no PII/secret leakage.

### Phase 8 — End-to-end and concurrency test suite

- **Files:** `test/booking-flow.e2e-spec.ts`, `test/payment-callback.e2e-spec.ts`, `test/refund.e2e-spec.ts`, extend `bookings.integration.spec.ts`.
- **Dependencies:** Phases 1–7.
- **Work:**
  1. HTTP e2e: search → quote → create → pay → signed callback → details → cancel → refund.
  2. Concurrency: two customers, last room; concurrent payment initiation; duplicate callbacks; expiry vs payment.
  3. Seed a full demo dataset (hotel, rooms, 60 days of inventory) — currently only roles/users are seeded (`src/database/seeds/`).
- **Acceptance:** Deterministic, isolated suite (dedicated test DB) that passes in CI; seeds allow a manual end-to-end run.
- **Tests:** All of the above, plus regression coverage for every issue in §6.

### 8.1 Dependency graph

```
Phase 0 (schema/migrations)
   ├── Phase 1 (search + quote)
   │      └── Phase 2 (payment abstraction + initiation)
   │             └── Phase 3 (callback + confirmation)
   │                    ├── Phase 4 (expiry/completion hardening)
   │                    └── Phase 5 (refunds + cancellation policy)
   │                           └── Phase 6 (partner/admin APIs)
   └───────────────────────────────┴── Phase 7 (hardening) ── Phase 8 (e2e)
```

---

## 9. Final Verdict

### 9.1 Can a customer currently select a room and create a booking?

**Yes.** `POST /api/bookings` with `hotel_id`, dates, guest counts, and `items[]` creates a booking, reserves inventory for every night, persists items and nightly price snapshots, and writes the initial status history — all in one transaction. The customer can then read it via `GET /api/bookings/:id` and `GET /api/bookings/my`. Preconditions: the hotel is `APPROVED`, rooms are active, inventory rows exist for every night, and the caller has the `CUSTOMER` role.

### 9.2 Can the backend calculate the correct price for every night?

**Yes, at booking time.** `BookingsService.create()` reads `room_inventories.price_per_night` per night inside the transaction, multiplies by room quantity, sums per item, and sums items into the booking subtotal/total using decimal-safe arithmetic. Prices are snapshotted in `booking_item_nights`. There is **no standalone quote endpoint** and **no discount support** (always `0.00`).

### 9.3 Can the application safely reserve inventory?

**Yes.** `RoomInventoriesService.reserveRooms()` locks the `(room_type_id, date)` row with `pessimistic_write`, rejects closed dates, rejects insufficient availability, and increments `reserved_rooms` inside the booking transaction. All nights are reserved in the same transaction, and any failure rolls everything back.

### 9.4 Can it prevent overbooking under concurrent requests?

**Yes, per room type and date.** The integration suite includes `never lets concurrent requests overbook the last room`. The database also enforces `reserved_rooms <= total_rooms`. Multi-item bookings lock rows in a deterministic order. Caveat: this guarantee assumes all reservation writes go through `reserveRooms()`; direct SQL is outside it.

### 9.5 Can a customer complete a real payment?

**No.** There is no payment initiation route, no payment provider, no payment URL/instructions, and no callback route. `PaymentsService.createAttempt()` is dead code from the HTTP perspective.

### 9.6 Can the system verify payment and confirm bookings?

**No, not over HTTP.** `processSuccess()` correctly verifies booking status, optional amount/currency, duplicate references, and performs an idempotent `PENDING → CONFIRMED` transition with history. But nothing invokes it outside tests, and it does not verify a provider signature because no provider exists.

### 9.7 Can unpaid bookings expire and release inventory?

**Yes, if enabled.** `expirePendingBookings()` runs every minute when `ENABLE_CRON=true`, and `expireBookingById()` locks the booking, verifies `PENDING` and `expires_at <= now`, releases inventory from persisted nights, and transitions to `EXPIRED` with history. It is exactly-once. With the documented default `ENABLE_CRON=false`, this does not run.

### 9.8 Can customers cancel bookings and receive refunds?

**Cancellation: yes. Refunds: no.** `POST /api/bookings/:id/cancel` works for owned `PENDING`/`CONFIRMED` bookings before check-in, releases inventory exactly once, and records history. There is no refund table, service, route, provider call, or `REFUNDED` transition. A paid booking that is cancelled keeps the customer's money.

### 9.9 Minimum work before the first end-to-end booking flow can be tested

1. Add the `payments` unique/index constraints and the `refunds`/`payment_events` tables (Phase 0).
2. Add `POST /api/bookings/:id/payments` returning a payment URL from a `MockPaymentProvider` (Phase 2).
3. Add a public, signature-verified `POST /api/payments/:provider/callback` that calls `processSuccess()`/`processFailure()` idempotently (Phase 3).
4. Handle paid-but-expired bookings so captured money is never left `PENDING` (Phase 4).
5. Add `POST /api/bookings/:id/refunds` (or automatic refund on cancellation) so a paid cancellation is financially closed (Phase 5).
6. Enable `ENABLE_CRON=true` in the test environment and seed a hotel, room types, and 30–60 days of inventory (currently missing from `src/database/seeds/`).
7. Add one HTTP e2e test covering search → quote → create → pay → callback → confirm → cancel → refund.

**Bottom line:** the booking and inventory core is production-quality for reservation integrity, but the module is **not ready for end-to-end booking implementation** until payments (C1–C4) and refunds (C3) exist. The highest-leverage first step is Phase 0 + Phase 2 + Phase 3, which together turn the already-correct `PaymentsService` primitives into a reachable, verifiable flow.

---

### Appendix A — Key evidence index

| Claim | Evidence |
|---|---|
| Booking creation is one transaction | `BookingsService.create()` — `this.bookingRepo.manager.transaction(...)` in `src/modules/bookings/bookings.service.ts` |
| Inventory is locked per night | `RoomInventoriesService.withInventoryLock()` — `lock: { mode: 'pessimistic_write' }` |
| Checkout is exclusive | `BookingsService.getStayDates()` — `allDates.slice(0, -1)` |
| Missing inventory is not fabricated | `RoomInventoriesService.findPublicAvailability()` — returns `has_inventory: false`, `bookable_rooms: 0` |
| Price snapshots persist | `BookingItemsService.createMany()`, `BookingItemNightsService.createMany()` |
| Expiration is exactly-once | `BookingsService.expireBookingById()` — status guard under lock |
| Cancellation releases once | `BookingsService.cancel()` — status guard under lock |
| Payments are unreachable | `src/modules/payments/payments.controller.ts` — only two `GET` handlers; no `processSuccess` reference outside specs |
| No refunds | `PaymentStatus.REFUNDED` declared in `payment.enum.ts` but never assigned |
| No migrations | `src/database/` contains only `data-source.ts` and `seeds/` |
| Guards are active | `src/modules/auth/auth.module.ts` — two `APP_GUARD` providers |
| Cron is opt-in | `BookingsService.expirePendingBookings()` — `ENABLE_CRON !== 'true'` returns early |
| Ownership checks exist | `BookingsService.assertBookingAccess()`, `BookingItemsService.assertBookingReadable`, `PaymentsService.assertBookingAccess()` |

---

# Implementation Report (2026-12-04)

This section is appended after the original audit. The audit above is preserved
unchanged as history. Where the implementation now differs from the audit, this
section is authoritative.

## A. Implementation summary

- Completed customer stay-aware hotel search, aggregate availability and price
  quote.
- Completed payment architecture with CASH, Stripe and MoMo providers, payment
  initiation, signature-verified callbacks, and cash collection.
- Completed booking lifecycle completion after checkout and hardened customer
  cancellation for paid bookings.
- Added Partner booking management and Admin status transition/cash collection.
- Added an additive, reversible migration and a compiled migration runner.

Refunds remain out of scope: no refund table, API, provider call, or workflow was
added. A booking whose payment already succeeded cannot be cancelled.

## B. API inventory

Public:

| Method | Endpoint | Purpose | Status |
|---|---|---|---|
| GET | `/api/hotels` | Existing approved-hotel listing | implemented |
| GET | `/api/hotels/search` | Stay-aware hotel search, including price sort | implemented |
| GET | `/api/hotels/:slug` | Hotel detail | existing |
| GET | `/api/public/hotels/:hotelId/rooms` | Active room types | existing |
| GET | `/api/public/hotels/:hotelId/rooms/:roomId/availability` | Per-night availability (inclusive range) | existing |
| POST | `/api/availability/check` | Aggregate multi-room availability | implemented |

Customer:

| Method | Endpoint | Status |
|---|---|---|
| POST | `/api/bookings` | existing |
| POST | `/api/bookings/quote` | implemented |
| GET | `/api/bookings/my` | existing |
| GET | `/api/bookings/:id` | existing |
| POST | `/api/bookings/:id/cancel` | existing, paid-cancellation blocked |
| POST | `/api/bookings/:bookingId/payments` | implemented |
| GET | `/api/bookings/:bookingId/payments` | existing |
| GET | `/api/payments/:id` | existing |

Partner:

| Method | Endpoint | Status |
|---|---|---|
| GET | `/api/partner/bookings` | implemented |
| GET | `/api/partner/bookings/:id` | implemented |
| POST | `/api/partner/bookings/:id/cancel` | implemented |
| GET | `/api/partner/bookings/:bookingId/payments` | implemented |
| POST | `/api/partner/bookings/:bookingId/payments/:paymentId/confirm-cash` | implemented |

Admin:

| Method | Endpoint | Status |
|---|---|---|
| GET | `/api/admin/bookings` | existing, filters extended |
| GET | `/api/admin/bookings/:id` | existing |
| PATCH | `/api/admin/bookings/:id/status` | implemented |
| POST | `/api/admin/bookings/:bookingId/payments/:paymentId/confirm-cash` | implemented |

Provider callbacks:

| Method | Endpoint | Status |
|---|---|---|
| POST | `/api/payments/stripe/webhook` | implemented |
| POST | `/api/payments/momo/callback` | implemented |

## C. Database changes

Migration: `src/database/migrations/1733400000000-AddPaymentProvidersAndLifecycle.ts`.

- `payments.provider`, `provider_reference`, `payment_url`, `failure_reason`,
  `collected_by_id`, `collected_at`.
- FK `FK_payments_collected_by` → `users(id)` `ON DELETE SET NULL`.
- Indexes `payments(provider_reference)` and `payments(booking_id, status)`.
- `bookings.completed_at`.
- Indexes `bookings(status, expires_at)` and `bookings(customer_id, created_at)`.

The migration was applied to the local database, reverted (columns verified
absent), and applied again. It is additive and idempotent. There is still no
baseline migration for pre-existing tables; `synchronize` is enabled only in
development and must not be used for production provisioning.

## D. Payment implementation

### CASH

Source implemented, automated tests passed, no sandbox needed.

- Initiation creates a PENDING cash payment and confirms the booking.
- `expires_at` is cleared, so online expiration cannot expire it.
- Only an owning Partner or an Admin can collect; the customer is forbidden.
- Collection sets SUCCESS, `collected_by_id`, `collected_at`, `paid_at`.
- Repeated collection is idempotent.
- Cash collection rejects Stripe/MoMo payments.

### Stripe

Source implemented, signature tests passed, sandbox integration NOT verified.

- Real Stripe REST Checkout Session creation (the official `stripe` SDK could not
  be installed in this offline environment; the REST API and documented signature
  scheme are used instead of a mock).
- Webhook verification over the raw body with timestamp tolerance.
- Amount/currency validation before state changes; VND zero-decimal handling.
- Not tested against Stripe sandbox (no credentials).

### MoMo

Source implemented, signature tests passed, sandbox integration NOT verified.

- MoMo v2 `captureWallet` request creation and HMAC-SHA256 signature.
- IPN signature verification, partner-code/amount validation.
- Not tested against the MoMo sandbox (no credentials).

## E. Security

- Customer ownership checks on booking and payment reads.
- Partner access resolved from the JWT to `partner_profiles`, then to owned
  hotels; another partner's booking returns 404.
- Admin access enforced by guard.
- Provider callbacks are signature-verified and public only for that reason.
- Payment amounts and currencies come from the booking, never the client.
- Cash collection cannot mark online payments successful.
- Booking/payment state changes use transactions and pessimistic locks.
- Duplicate and out-of-order callbacks are handled idempotently.

## F. Test results actually executed

| Command | Result |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | pass |
| `npm run build` | pass |
| `npm run lint` | 0 errors, 2 pre-existing warnings |
| `npx vitest run` | 53 files, 677 tests passed |
| `npm run test:e2e` | 3 files, 7 tests passed |

The PostgreSQL integration suite ran against the local test database. Stripe and
MoMo were verified only with locally generated signatures, not provider sandboxes.

The 23 tests that previously failed were repaired without deleting, skipping or
weakening any test. Their root causes were: an inactive `is_active` fixture in the
auth spec, a missing `distinct` QueryBuilder mock in the users spec, a missing
`UserEntity` repository provider in the partners spec, and a production
cancellation guard that did not reliably check for a successful payment.

## G. Remaining limitations

1. No live Stripe/MoMo sandbox verification.
2. A verified payment arriving after booking expiry/cancellation is recorded as
   SUCCESS with a reconciliation note; refunds are out of scope.
3. No HTTP booking/payment e2e test; integration tests call services directly.
4. No client idempotency key for booking creation; concurrency is serialized by
   the booking row lock.

## H. Readiness assessment

| Area | Score | Basis |
|---|---:|---|
| CUSTOMER | 95 | Search, availability, quote, booking, CASH/online initiation, reads, cancellation |
| PARTNER | 90 | Owned-hotel list/detail/cancel, payments, cash collection |
| ADMIN | 90 | All-booking list/detail/filters, status transitions, cash collection |
| CASH | 98 | Fully implemented and integration-tested |
| Stripe | 65 | Real integration and signatures tested; sandbox unverified |
| MoMo | 65 | Real integration and signatures tested; sandbox unverified |
| End-to-end booking | 70 | Service-level flows verified; no HTTP e2e or live gateway |

Overall readiness: **82 / 100**.
