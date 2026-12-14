# Booking Hotel — Backend API

REST API for a multi-role hotel booking platform. The backend covers hotel partner onboarding and moderation, room types, daily inventory and availability, bookings with nightly price snapshots, cancellations with policy-based refunds, online and cash payments, guest reviews, and platform reporting.

The API is built with NestJS, TypeORM and PostgreSQL. It is the backend for the Hotel Booking application; the frontend is a separate project and is not part of this repository.

| Item              | Value                                                 |
| ----------------- | ----------------------------------------------------- |
| Package name      | `booking-hotel`                                       |
| Repository        | https://github.com/SBPhungNguyen1/booking-hotel-be-v1 |
| API base path     | `/api`                                                |
| Swagger UI        | `/api-docs`                                           |
| Default HTTP port | `3001` (from `PORT`)                                  |
| License           | `UNLICENSED` (`private: true`)                        |

![alt text](image.png)

### Demo Accounts

Try the application: [Booking Hotel – Live Website](https://booking-hotel-omega-drab.vercel.app/)

| Role     | Email                     | Password          |
| -------- | ------------------------- | ----------------- |
| Admin    | admin@bookinghotel.com    | _Not public_      |
| Partner  | partner@bookinghotel.com  | `Partner@123456`  |
| Customer | customer@bookinghotel.com | `Customer@123456` |

## Overview

The system serves three user roles:

- **CUSTOMER** — searches approved hotels, checks availability, books rooms, pays, cancels, and reviews a completed stay.
- **PARTNER** — registers a business profile, creates hotels, manages rooms, daily inventory and images, handles bookings of owned hotels, records cash collection, and replies to reviews.
- **ADMIN** — moderates hotels, manages lookup data (categories, amenities), manages cancellation policies and refunds, reads every booking, and views platform dashboards.

Key architectural characteristics:

- Feature modules under `src/modules`, each owning its controllers, services, DTOs and TypeORM entities.
- A global JWT guard plus a global role guard; public routes are opt-in with `@Public()`.
- One write path per business action: booking creation, cancellation, payment confirmation and refunds run inside database transactions with pessimistic row locks.
- Immutable booking snapshots: nightly prices, the cancellation policy and room names are copied into the booking, so later changes to inventory or policy never rewrite history.
- Daily inventory rows (`room_type_id`, `date`) are the single source of availability; missing inventory means "not bookable", not "unlimited".
- A shared response envelope for successful responses and translated error messages (English and Vietnamese).

## Features

**Authentication and accounts**

- Email/password registration, login, logout and refresh-token rotation.
- Bcrypt password hashing; refresh tokens stored as SHA-256 hashes in `refresh_tokens`.
- Google OAuth 2.0 sign-in that links or creates a `CUSTOMER` account.
- Access-token revocation through a Redis `jti` blacklist.
- Personal profile read/update and password change.
- Role-based access control with `ADMIN`, `PARTNER` and `CUSTOMER`.

**Hotel management**

- Partner business profiles (`partner_profiles`) linked one-to-one to a user.
- Hotel drafts, submission for approval, cancellation of a pending submission, approval, rejection with a reason, suspension and restore.
- Hotel amenity associations, hotel images with a single thumbnail per hotel, and public hotel search by city, type, star rating, amenities, and stay requirements.
- Admin moderation endpoints for all hotel lifecycle states.

**Rooms and inventory**

- Room types per hotel with occupancy limits, total room capacity, base price and currency.
- Daily inventory per room type and date with `total_rooms`, `reserved_rooms`, `price_per_night` and `is_closed`.
- Single-date and bulk inventory creation (atomic, maximum 366 days).
- Partner inventory updates that cannot touch `reserved_rooms`.
- Public daily availability and a stay-level availability check.
- Room image management with an atomic reorder operation.

**Bookings**

- Price quote without reserving inventory.
- Transactional booking creation that reserves every occupied night and stores nightly price snapshots.
- Customer, partner and admin booking views with filters and pagination.
- Cancellation with inventory release and refund calculation from the booking's policy snapshot.
- Automatic expiration of unpaid bookings and automatic completion after check-out (when `ENABLE_CRON=true`).
- Append-only booking status history.

**Payments and refunds**

- Cash at hotel, Stripe Checkout and MoMo payment gateways.
- Hosted payment URLs; the booking is confirmed only after a signature-verified provider callback.
- Raw-body webhook signature verification for Stripe and MoMo.
- Cash collection recorded by the owning partner or an admin.
- Refund lifecycle (`PENDING`, `PROCESSING`, `SUCCEEDED`, `FAILED`) with provider refunds, manual cash payouts, retry and reconciliation.

**Reviews and reporting**

- One review per completed, checked-out booking; public ratings summary and listing.
- Partner replies to reviews; admin moderation by soft delete.
- Admin and partner dashboards with booking, payment, revenue and hotel statistics in `Asia/Ho_Chi_Minh`.

## Tech Stack

## Tech Stack

| Category             | Technology                                                                    |
| -------------------- | ----------------------------------------------------------------------------- |
| Runtime              | Node.js 24                                                                    |
| Framework            | NestJS 12 (`@nestjs/common`, `@nestjs/core`)                                  |
| Language             | TypeScript 6.0                                                                |
| Module system        | ESM (`"type": "module"`)                                                      |
| Database             | PostgreSQL 16 (Supabase)                                                      |
| ORM                  | TypeORM 1.1 with `@nestjs/typeorm`                                            |
| Cache / token store  | Redis (Upstash Redis, `ioredis`)                                              |
| Object storage / CDN | ImageKit (`@imagekit/nodejs`)                                                 |
| Authentication       | JWT (`@nestjs/jwt`, `passport-jwt`), bcrypt, Google OAuth 2.0                 |
| Payments             | Stripe Checkout API, MoMo Payment Gateway, cash                               |
| API documentation    | `@nestjs/swagger` + `swagger-ui-express`                                      |
| Validation           | `class-validator`, `class-transformer`, `I18nValidationPipe` (`@nestjs/i18n`) |
| Scheduling           | `@nestjs/schedule` (`@Cron`)                                                  |
| Testing              | Vitest 4, Supertest 7, `@vitest/coverage-v8`                                  |
| Linting / formatting | Oxlint (type-aware), Prettier                                                 |
| Package manager      | pnpm 10.30.2, lockfile `pnpm-lock.yaml`                                       |
| Containerization     | Docker Compose (PostgreSQL, Redis, MinIO for local development)               |
| Backend hosting      | Render                                                                        |
| Frontend hosting     | Vercel                                                                        |
| Database hosting     | Supabase                                                                      |
| Redis hosting        | Upstash                                                                       |
| Bot protection       | Cloudflare Turnstile                                                          |

## Architecture

### Project structure

```text
src/
├── main.ts                     # bootstrap: /api prefix, validation, CORS, Swagger
├── app.module.ts               # root module: config, TypeORM, i18n, feature modules
├── app.controller.ts           # GET /api status route
├── app.service.ts
├── common/
│   ├── base/                   # ApiResponseDto, BaseListDto, pagination interface
│   ├── decorators/             # @Public, @OptionalAuth, @Roles, @ExtractToken
│   ├── entities/               # BaseEntity (uuid id, timestamps, soft delete)
│   ├── enums/                  # roles, hotel status, booking, payment, refund
│   ├── interceptors/           # TransformInterceptor
│   ├── types/                  # authenticated request types
│   ├── utils/                  # calendar dates, money, password, token
│   └── validators/             # @IsCalendarDate
├── database/
│   ├── data-source.ts          # CLI DataSource (seeding)
│   ├── migrate.ts              # compiled migration runner
│   ├── migrations/             # payment/refund/cancellation incremental migrations
│   └── seeds/                  # demo data seeders (roles, users, hotels, bookings...)
├── i18n/
│   ├── en/                     # common, errors, validation, auth messages
│   └── vi/
└── modules/
    ├── auth/                   # login, register, refresh, logout, Google OAuth
    ├── users/                  # admin user management
    ├── roles/                  # role lookup for admins
    ├── partners/               # partner business profiles
    ├── categories/             # amenity categories
    ├── amenities/              # amenities
    ├── hotels/                 # partner, public and admin hotel endpoints
    ├── hotel-images/           # hotel image gallery + thumbnail
    ├── rooms/                  # room types (partner) and public room types
    ├── room-images/            # room type images
    ├── room-inventories/       # daily inventory, availability checks
    ├── bookings/               # customer, partner and admin bookings
    ├── booking-items/          # read-only booking items
    ├── booking-item-nights/    # read-only nightly snapshots
    ├── payments/               # payment attempts, providers, webhooks, cash
    ├── cancellation-policies/  # policy and rule management, active policy
    ├── cancellation-policy-rules/
    ├── refunds/                # refund lifecycle and reconciliation
    ├── reviews/                # customer, partner, admin, public reviews
    ├── profiles/               # personal profile and password
    ├── media/                  # ImageKit upload endpoint
    ├── dashboards/             # admin and partner analytics
    └── redis/                  # global ioredis provider
```

### Module responsibilities

| Module                                                | Responsibility                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `auth`                                                | Credentials, JWT issuance and rotation, logout and revocation, Google OAuth, global auth/role guards |
| `users`                                               | Admin management of user accounts and role assignments                                               |
| `roles`                                               | Role lookup and admin role updates                                                                   |
| `partners`                                            | Partner business profile creation and management                                                     |
| `categories` / `amenities`                            | Shared hotel amenity catalog                                                                         |
| `hotels`                                              | Hotel CRUD, lifecycle and moderation, public discovery                                               |
| `hotel-images`                                        | Hotel gallery, thumbnail promotion, access rules                                                     |
| `rooms`                                               | Room type CRUD, activation, capacity checks                                                          |
| `room-images`                                         | Room image CRUD and ordering                                                                         |
| `room-inventories`                                    | Daily inventory, reservation/release helpers, availability                                           |
| `bookings`                                            | Pricing quote, booking creation, cancellation, expiry, admin and partner views                       |
| `booking-items` / `booking-item-nights`               | Read-only booking line items and price snapshots                                                     |
| `payments`                                            | Payment attempts, Stripe/MoMo adapters, callbacks, cash collection                                   |
| `cancellation-policies` / `cancellation-policy-rules` | Global policy, rules and snapshots                                                                   |
| `refunds`                                             | Refund creation, provider refunds, manual payout, retry, reconciliation                              |
| `reviews`                                             | Completed-stay reviews, replies, rating summaries                                                    |
| `profiles`                                            | Current user's profile and password                                                                  |
| `media`                                               | Validated image upload to ImageKit                                                                   |
| `dashboards`                                          | Aggregated admin and partner reporting                                                               |
| `redis`                                               | Shared Redis client for token blacklisting                                                           |

Controllers translate HTTP input, DTOs validate it, and services own authorization, business rules and transactions. Cross-module work goes through exported services (`BookingsService`, `RoomInventoriesService`, `RefundsService`, `CancellationPoliciesService`, `ReviewsService`), not through controller-to-controller calls.

### System architecture

```mermaid
flowchart LR
    FE["Frontend SPA<br/>localhost:3000"] -->|"JSON over HTTPS"| API

    subgraph API["NestJS API :3001"]
        G[Global JwtAuthGuard + RolesGuard]
        C[Controllers<br/>/api]
        S[Domain services<br/>transactions + rules]
        G --> C --> S
    end

    S -->|"TypeORM"| PG[("PostgreSQL 16")]
    S -->|"ioredis"| RD[("Redis 7<br/>jti blacklist")]
    S -->|signed webhooks| SP[Stripe Checkout]
    S -->|IPN callback| MM[MoMo Gateway]
    S -->|server-side upload| IK[ImageKit CDN]
    U[Google OAuth] -->|authorization code| API
```

## Main Business Workflows

### Authentication and token lifecycle

1. `POST /api/auth/register` normalizes the email, rejects duplicates, resolves the requested role, hashes the password with bcrypt, stores the user and returns a safe user object without `password_hash`.
2. `POST /api/auth/login` compares the password with bcrypt, then issues an access token and a refresh token signed with `JWT_SECRET` and `JWT_REFRESH_SECRET`.
3. Both tokens carry `sub`, `email`, `name`, `roles` and a random `jti`. The refresh token is stored as a SHA-256 hash with its expiry in `refresh_tokens`.
4. Every protected request passes the global `JwtStrategy`, which reads the Bearer token and rejects it if `blacklist:jti:<jti>` exists in Redis.
5. `POST /api/auth/refresh` verifies the refresh JWT, locks the stored token row, checks revocation and expiry, reloads the user with roles and `is_active`, issues a new token pair, revokes the old row and stores the new hash in one transaction.
6. `POST /api/auth/logout` revokes the stored refresh token and writes the access token's `jti` to Redis for the remaining token lifetime.
7. Google OAuth ends at `GET /api/auth/google/callback`, which redirects to `FRONTEND_URL/auth/callback#access_token=...&refresh_token=...&roles=...`. If the OAuth account is new, a `CUSTOMER` user is created with a random password hash.

A user with several roles passes a role guard when at least one required role is present (any-of semantics). Role checks are also repeated in services for partner ownership and admin operations.

### Hotel lifecycle

```text
DRAFT ──submit──> PENDING_APPROVAL ──approve──> APPROVED ──suspend──> SUSPENDED
  ▲                     │                          ▲                      │
  │                     │ reject                   └──────restore─────────┘
  └──cancel-submission──┘         │
  ▲                               ▼
  └────────────────────────── REJECTED ──submit──> PENDING_APPROVAL
```

- Hotel edits and deletion are allowed only in `DRAFT` or `REJECTED`; deletion is soft.
- Submission requires `name`, `slug`, `hotel_type`, `address`, `city` and `country` to be non-empty.
- Approval is allowed only from `PENDING_APPROVAL`, records `approved_by_id` and `approved_at`, and repeats the completeness check.
- Rejection requires a non-empty reason, stored in `rejection_reason`.
- Suspension is allowed only from `APPROVED`; restore returns the hotel to `APPROVED`.
- Public hotel endpoints only expose `APPROVED`, non-deleted hotels.
- Room types, images and daily inventory are editable while the hotel is `DRAFT`, `REJECTED` or `APPROVED`; `PENDING_APPROVAL` and `SUSPENDED` freeze those changes.

### Room and inventory management

- A room type belongs to exactly one hotel (`room_types.hotel_id`) and has a capacity (`total_rooms`) that bounds daily inventory.
- Daily inventory is unique per `(room_type_id, date)`. Partners create single dates or an inclusive bulk range of at most 366 days.
- Partners may set `total_rooms`, `price_per_night` and `is_closed`; they cannot set `reserved_rooms`. Reservation quantities are changed only by booking workflows.
- `total_rooms` cannot exceed the room type capacity, and `reserved_rooms` cannot exceed `total_rooms`.
- Inventory with `reserved_rooms > 0` cannot be deleted. Updates and deletes are soft deletes and are restored when a date is recreated.
- Public availability reports a date with no inventory as `has_inventory: false`, `available_rooms: 0` and `bookable_rooms: 0`. The room type base price is never used as a fallback.

### Booking creation

```mermaid
sequenceDiagram
    autonumber
    participant C as Customer SPA
    participant API as BookingsController
    participant BS as BookingsService
    participant CP as CancellationPoliciesService
    participant INV as RoomInventoriesService
    participant DB as PostgreSQL

    C->>API: POST /api/bookings (hotel, dates, guest, items)
    API->>BS: create(dto, verified JWT user)
    BS->>BS: validate CUSTOMER role, dates, occupancy, eligibility
    BS->>DB: BEGIN transaction
    BS->>CP: getActivePolicySnapshot(manager)
    CP-->>BS: policy snapshot (or fail when none is active)
    loop room types sorted by id
        loop each occupied night
            BS->>INV: reserveRooms(room, date, qty, manager)
            INV->>DB: SELECT ... FOR UPDATE, increment reserved_rooms
        end
    end
    BS->>DB: insert booking (PENDING, expiry, totals)
    BS->>DB: insert booking_items + booking_item_nights
    BS->>DB: insert booking_status_history (PENDING)
    BS->>DB: COMMIT
    BS-->>API: BookingResponseDto
    API-->>C: 201 with items, nightly prices and history
```

Verified rules in `BookingsService.create`:

- `check_out_date` is exclusive; occupied nights are `check_in_date ... check_out_date - 1 day`.
- The stay cannot exceed 366 nights, and check-in cannot be in the past (business timezone).
- The hotel must be `APPROVED`; each room type must be active and belong to that hotel.
- All room types must use the same currency.
- Per-item occupancy must fit `max_adults * quantity` and `max_children * quantity`; the booking-level guest counts must equal the sum of item counts.
- An active cancellation policy is required; its rules are copied into `bookings.cancellation_policy_snapshot`.
- Inventory is reserved for every night in one transaction. Items are sorted by `room_type_id`, and each inventory row is locked with `pessimistic_write`, so concurrent bookings serialize on the same rows.
- The booking starts as `PENDING` with `expires_at = now + BOOKING_EXPIRATION_MINUTES` (default 15 minutes).
- Booking code format: `BK-` plus 16 uppercase hex characters, retried up to 5 times to avoid collisions.

`POST /api/bookings/quote` performs the same validation and price calculation but never locks or reserves inventory. Booking creation always revalidates.

### Booking status and cancellation

Allowed transitions:

| From        | Allowed to                          |
| ----------- | ----------------------------------- |
| `PENDING`   | `CONFIRMED`, `CANCELLED`, `EXPIRED` |
| `CONFIRMED` | `CANCELLED`, `COMPLETED`            |
| `CANCELLED` | —                                   |
| `EXPIRED`   | —                                   |
| `COMPLETED` | —                                   |

- Customer and partner cancellation is allowed only for `PENDING` or `CONFIRMED` bookings whose check-in time has not passed.
- Cancellation locks the booking row, calculates refunds from the booking's policy snapshot using the hours remaining until check-in, releases inventory from the persisted `booking_item_nights` rows, and writes the status transition in the same transaction.
- Inventory release is driven only by stored rows, grouped by `(room_type_id, date)` and sorted for deterministic lock order.
- Admin status changes accept only `CANCELLED` or `COMPLETED` with a non-empty reason. Admin cancellation is allowed after check-in as an operational override, using the policy's 0-hour rule.
- Every status change appends a row to `booking_status_history`.
- When `ENABLE_CRON=true`, a job runs every minute and expires `PENDING` bookings whose `expires_at` has passed (releasing inventory), and completes `CONFIRMED` bookings whose check-out date has been reached.

### Payment flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Customer SPA
    participant P as PaymentsController
    participant PS as PaymentsService
    participant PR as Provider (Stripe/MoMo)
    participant DB as PostgreSQL

    C->>P: POST /api/bookings/:id/payments {payment_method}
    P->>PS: initiatePayment(...)
    PS->>DB: BEGIN, lock booking, validate PENDING and not expired
    PS->>DB: create exactly one PENDING payment attempt
    alt CASH
        PS->>DB: confirm booking, clear expiry
        PS-->>C: 201 {payment_url: null}
    else STRIPE or MOMO
        PS->>PR: create hosted session
        PR-->>PS: session reference + payment URL
        PS->>DB: store provider, reference and URL
        PS-->>C: 201 {payment_url}
        PR-->>P: POST webhook / IPN (raw body)
        P->>PS: handleProviderCallback(...)
        PS->>PS: verify signature, match payment, check amount/currency
        PS->>DB: mark payment SUCCESS and confirm booking
        PS-->>PR: 200 (Stripe) / 204 (MoMo)
    end
```

Payment rules confirmed by the code:

- The amount and currency always come from the booking; the client cannot send them.
- A booking can have at most one `PENDING` attempt and at most one `SUCCESS` attempt.
- `CASH` confirms the booking immediately and leaves the payment `PENDING` until the owning partner or an admin records collection (`confirm-cash`).
- `STRIPE` and `MOMO` keep the booking `PENDING` until a verified callback succeeds.
- Disabled or unconfigured providers fail fast; there is no fallback to another method or to `MOCK`.
- Stripe signatures are checked against the raw body with a 300-second timestamp tolerance and timing-safe comparison. MoMo signatures are verified over the documented field order.
- Duplicate callbacks are idempotent: an already successful payment is returned unchanged, and a duplicate transaction reference is rejected.
- A signed event that matches no local payment is acknowledged and logged as `UNMATCHED`; it never creates or confirms a payment.
- A payment captured after the booking was cancelled, expired or completed is recorded as `SUCCESS` and a full refund is created through the refunds module.
- Failed attempts do not cancel a booking; the booking still expires through its own expiry.

### Cancellation policy and refunds

- Exactly one cancellation policy can be active. This is enforced by a partial unique index on `is_active = true`.
- A policy needs at least one rule, unique `hours_before_checkin` values, percentages from 0 to 100 with at most two decimals, and a **0-hour catch-all rule**.
- Rules are snapshotted at booking creation as `{hoursBeforeCheckin, refundPercentage, displayOrder}`; changing the policy never changes an existing booking.
- On cancellation, the applicable rule is the one with the greatest threshold not above the remaining hours before check-in. Refund arithmetic uses integer minor units and rounds down.
- Only payments with status `SUCCESS` are refundable. Refunds already `PENDING`, `PROCESSING` or `SUCCEEDED` are subtracted first, so the same money cannot be reserved twice.
- A refund is never sent twice while its provider outcome is unknown: network errors and provider 5xx responses leave it in `PROCESSING`.
- Cash refunds are paid manually and confirmed by an admin. Online refunds are processed through the provider; an admin can `retry` a definitively failed/pending refund or `refresh` a processing one.
- A paid booking created before policy snapshots existed cannot be cancelled; the API returns an explicit error instead of guessing a refund.

### Reviews

- Only a `CUSTOMER` can create a review, only for their own booking, and only when the booking is `COMPLETED` and its check-out date has passed.
- The hotel is derived from the booking's room types; the customer comes from the JWT.
- One review per booking (`reviews.booking_id` is unique), rating 1–5, comment up to 2000 characters.
- Only a partner owning the hotel can reply. Public listings expose only an abbreviated customer name and avatar.
- Admin moderation uses the same soft-delete convention as the rest of the API.

## Getting Started

### Prerequisites

| Requirement                    | Notes                                                |
| ------------------------------ | ---------------------------------------------------- |
| Node.js 24                     | Version used by CI                                   |
| pnpm 10.30.2                   | Version used by CI; `pnpm-lock.yaml` is the lockfile |
| Docker Desktop / Docker Engine | Runs PostgreSQL, Redis and MinIO                     |
| PostgreSQL 16                  | Provided by Compose, or an external instance         |
| Redis 7                        | Required; the API connects at boot                   |
| ImageKit account               | Required at boot by the media provider               |
| Google OAuth client            | Required at boot by the Google strategy              |
| Stripe and/or MoMo account     | Optional; only needed to use that payment method     |

### 1. Clone the repository

```bash
git clone https://github.com/SBPhungNguyen1/booking-hotel-be-v1.git
cd booking-hotel-be-v1
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Windows PowerShell equivalent:

```powershell
Copy-Item .env.example .env
```

The template starts with a literal `[TEMPLATE]` line; remove that line before using the file. Fill every value marked below as required. The Docker Compose file reads its service settings from the same `.env`.

### 4. Start infrastructure

`docker-compose.yml` defines three services:

| Service      | Image                | Purpose                                        |
| ------------ | -------------------- | ---------------------------------------------- |
| `postgresql` | `postgres:16`        | Application database                           |
| `redis`      | `redis:7-alpine`     | Token blacklist and revoke list                |
| `minio`      | `minio/minio:latest` | Object storage container (not used by the API) |

```bash
docker compose up -d
docker compose ps
```

Stop containers:

```bash
docker compose stop
```

Stop and remove containers plus persisted volumes:

```bash
docker compose down -v
```

The Compose file expects `CONTAINER_NAME`, `DB_*`, `TZ`, `REDIS_CONTAINER_NAME`, `REDIS_PORT`, `MINIO_*` and `MINIO_CONSOLE_PORT` to be set. Redis is published on `REDIS_PORT` (the example uses `6380`).

### 5. Initialize the database

The application does **not** create the database itself. Create the database named in `DB_DATABASE` first (Compose creates it from `POSTGRES_DB`).

Schema behavior by environment:

- `NODE_ENV=development` — TypeORM `synchronize` is `true`, so tables are created from the entities at boot. This is convenient for local work and unsafe for a shared database.
- Any other value (including production) — `synchronize` is `false`. The schema must be prepared with migrations.

The repository contains two incremental migrations:

- `1733400000000-AddPaymentProvidersAndLifecycle` — adds payment provider/collection columns, indexes and `bookings.completed_at`.
- `1733500000000-AddCancellationPoliciesAndRefunds` — creates `cancellation_policies`, `cancellation_policy_rules` and `refunds`, and adds cancellation columns to `bookings`.

There is **no initial migration that creates the base schema**. On a fresh production database, prepare the base tables first (for example from a development `synchronize` build), then run the migrations.

Run, inspect or revert migrations:

```bash
pnpm migration:run
pnpm migration:show
pnpm migration:revert
```

Each command builds the project first, then runs `dist/database/migrate.js` against `dist` entities and migrations.

### 6. Seed demo data (optional)

```bash
pnpm seed
```

The main seeder runs role, user, amenity, cancellation policy, hotel, room type, inventory, booking, payment and review seeders. Seeding refuses to run unless `NODE_ENV` is `development` or `test` and the database name does not look like production. It requires the `SEED_*` account variables from `.env.example`.

### 7. Run the application

```bash
pnpm dev
```

Verified URLs from `src/main.ts`:

- API: `http://localhost:3001/api`
- Swagger UI: `http://localhost:3001/api-docs`
- Status route: `GET http://localhost:3001/api` returns `"Hello World!"` inside the response envelope.

`HOST` and `PORT` are read from the environment; `PORT` defaults to `3001` in code. CORS currently allows only `http://localhost:3000` with the methods and headers listed in `main.ts`.

## Environment Variables

Values come from `.env.example`. "Required" means the application reads the value with `getOrThrow` (or an equivalent hard check) and fails to boot or to perform the related action without it.

### Application

| Variable                                                  | Required | Description                                                                                           |
| --------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                | Yes      | Enables schema synchronization only when set to `development`; seeders accept `development` or `test` |
| `PORT`                                                    | No       | HTTP port; code default `3001`                                                                        |
| `HOST`                                                    | No       | Host printed in the startup log; default `localhost`                                                  |
| `TZ`                                                      | Yes      | Business timezone applied to the process and PostgreSQL session, e.g. `Asia/Ho_Chi_Minh`              |
| `FRONTEND_URL`                                            | No       | Redirect target after Google OAuth; default `http://localhost:3000`                                   |
| `ENABLE_CRON`                                             | No       | `true` enables the booking expiry and completion jobs                                                 |
| `BOOKING_EXPIRATION_MINUTES`                              | No       | Lifetime of an unpaid booking; default `15`                                                           |
| `APP_LANGUAGE`, `FALLBACK_LANGUAGE`, `REQUEST_BODY_LIMIT` | No       | Present in the template but not read by the current code                                              |

### Database

| Variable         | Required | Description                                            |
| ---------------- | -------- | ------------------------------------------------------ |
| `DB_HOST`        | Yes      | PostgreSQL host                                        |
| `DB_PORT`        | Yes      | PostgreSQL port                                        |
| `DB_USERNAME`    | Yes      | Database user                                          |
| `DB_PASSWORD`    | Yes      | Database password                                      |
| `DB_DATABASE`    | Yes      | Database name                                          |
| `CONTAINER_NAME` | Compose  | PostgreSQL container name used by `docker-compose.yml` |

### Authentication

| Variable                 | Required   | Description                                            |
| ------------------------ | ---------- | ------------------------------------------------------ |
| `JWT_SECRET`             | Yes        | Access-token signing secret                            |
| `JWT_REFRESH_SECRET`     | Yes        | Refresh-token signing secret (must differ in practice) |
| `JWT_EXPIRES_IN`         | Yes        | Access-token lifetime, e.g. `15m`                      |
| `JWT_REFRESH_EXPIRES_IN` | Yes        | Refresh-token lifetime, e.g. `7d`                      |
| `SALT_ROUNDS`            | No         | Bcrypt cost; default `10`                              |
| `GOOGLE_CLIENT_ID`       | Yes (boot) | Google OAuth client id                                 |
| `GOOGLE_CLIENT_SECRET`   | Yes (boot) | Google OAuth client secret                             |
| `GOOGLE_CALLBACK_URL`    | Yes (boot) | OAuth redirect URL registered with Google              |

### Redis

| Variable                                                 | Required | Description                                                                             |
| -------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| `REDIS_HOST`                                             | Yes      | Redis host                                                                              |
| `REDIS_PORT`                                             | Yes      | Redis port (Compose example: `6380`)                                                    |
| `REDIS_PASSWORD`, `REDIS_PREFIX`, `REDIS_CONTAINER_NAME` | No       | Container name is used by Compose; password and prefix are not read by the Redis client |

### Payments

| Variable                                                  | Required    | Description                                                     |
| --------------------------------------------------------- | ----------- | --------------------------------------------------------------- |
| `STRIPE_ENABLED`                                          | No          | `true` enables Stripe; default `false`                          |
| `STRIPE_SECRET_KEY`                                       | Conditional | Required when Stripe is enabled                                 |
| `STRIPE_WEBHOOK_SECRET`                                   | Conditional | Required when Stripe is enabled; used for signature checks      |
| `STRIPE_CURRENCY`                                         | No          | Expected currency, e.g. `VND`                                   |
| `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`                 | Conditional | Required to create a Stripe Checkout session                    |
| `MOMO_ENABLED`                                            | No          | `true` enables MoMo; default `false`                            |
| `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY` | Conditional | Required when MoMo is enabled                                   |
| `MOMO_ENDPOINT`                                           | No          | Create endpoint; defaults to the MoMo test gateway              |
| `MOMO_REDIRECT_URL`, `MOMO_IPN_URL`                       | Conditional | Required when MoMo is enabled                                   |
| `MOMO_REFUND_ENDPOINT`, `MOMO_REFUND_QUERY_ENDPOINT`      | No          | Optional refund endpoints; defaults are defined in the provider |

### Media and seeds

| Variable                                              | Required   | Description                                                                                          |
| ----------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| `IMAGEKIT_PRIVATE_KEY`                                | Yes (boot) | ImageKit private key                                                                                 |
| `IMAGEKIT_URL_ENDPOINT`                               | Yes (boot) | ImageKit URL endpoint (validated at boot)                                                            |
| `IMAGEKIT_PUBLIC_KEY`                                 | No         | Present in the template; not read by the server code                                                 |
| `MINIO_*`                                             | Compose    | Used by the MinIO container only; not read by the API                                                |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`             | Seeding    | Admin demo account                                                                                   |
| `SEED_PARTNER_1_EMAIL` … `SEED_PARTNER_5_PASSWORD`    | Seeding    | Demo partner accounts; slot 1 falls back to legacy `SEED_PARTNER_EMAIL` / `SEED_PARTNER_PASSWORD`    |
| `SEED_CUSTOMER_1_EMAIL` … `SEED_CUSTOMER_10_PASSWORD` | Seeding    | Demo customer accounts; slot 1 falls back to legacy `SEED_CUSTOMER_EMAIL` / `SEED_CUSTOMER_PASSWORD` |

## API Reference

### Conventions

- Global prefix: `/api`. There is no URI versioning.
- Swagger/OpenAPI UI: `http://localhost:3001/api-docs`. The OpenAPI document is generated from controller decorators.
- Authentication: `Authorization: Bearer <access_token>` on every route not marked **Public**.
- Success envelope (applied by the global interceptor):

```json
{
  "code": 201,
  "message": "Success",
  "data": {}
}
```

`code` is the HTTP status, `message` is translated `common.success`, and `data` is the handler result. File uploads and webhooks use the same envelope for normal JSON responses; webhook acknowledgements are small JSON objects.

- Paginated lists return `data: { items: [...], meta: { total, page, limit, total_pages } }`.
- List queries extend `BaseListDto`: `page` (integer ≥ 1), `limit` (integer ≥ 1, or `-1` to return everything without pagination), optional `sort_by` and `sort_order` (`ASC`/`DESC`). `page` and `limit` are required by the DTO validators on these routes. Hotel queries also accept `order` as an alias for sort direction.
- Dates use `YYYY-MM-DD`. Money values are decimal strings with two decimals, for example `"4500000.00"`.
- Exhaustive request/response schemas are in Swagger; the tables below list the implemented routes.

<details>
<summary><b>Endpoint summary (140 routes)</b> - bấm để xem</summary>

<br>

<!-- ### Endpoint summary -->

140 route handlers are registered. "Bearer" means any authenticated user unless a role is named.

### Health

| Method | Endpoint | Description                            | Access |
| ------ | -------- | -------------------------------------- | ------ |
| GET    | `/api`   | Status route, returns `"Hello World!"` | Public |

### Authentication

| Method | Endpoint                    | Description                                     | Access |
| ------ | --------------------------- | ----------------------------------------------- | ------ |
| POST   | `/api/auth/register`        | Create a user account                           | Public |
| POST   | `/api/auth/login`           | Email/password sign-in                          | Public |
| POST   | `/api/auth/refresh`         | Rotate the token pair                           | Public |
| POST   | `/api/auth/logout`          | Revoke refresh token and blacklist access token | Bearer |
| GET    | `/api/auth/google`          | Start Google OAuth                              | Public |
| GET    | `/api/auth/google/callback` | OAuth callback, redirects with tokens           | Public |

### Account and profiles

| Method | Endpoint                        | Description                               | Access |
| ------ | ------------------------------- | ----------------------------------------- | ------ |
| GET    | `/api/profiles/me`              | Current user's profile                    | Bearer |
| PATCH  | `/api/profiles/me`              | Update `full_name`, `phone`, `avatar_url` | Bearer |
| PATCH  | `/api/profiles/change-password` | Change current password                   | Bearer |

### Users, roles, partners

| Method | Endpoint              | Description                                   | Access                |
| ------ | --------------------- | --------------------------------------------- | --------------------- |
| POST   | `/api/users`          | Create a user                                 | ADMIN                 |
| GET    | `/api/users`          | List users                                    | ADMIN                 |
| GET    | `/api/users/:id`      | Get a user                                    | ADMIN                 |
| PATCH  | `/api/users/:id`      | Update a user                                 | ADMIN                 |
| DELETE | `/api/users/:id`      | Delete a user                                 | ADMIN                 |
| GET    | `/api/roles`          | List roles                                    | ADMIN                 |
| GET    | `/api/roles/:id`      | Get a role                                    | ADMIN                 |
| PATCH  | `/api/roles/:id`      | Update a role                                 | ADMIN                 |
| POST   | `/api/partners`       | Create own partner profile                    | PARTNER               |
| POST   | `/api/partners/admin` | Create a partner profile for an existing user | ADMIN                 |
| GET    | `/api/partners`       | List partner profiles                         | ADMIN                 |
| GET    | `/api/partners/:id`   | Get a partner profile                         | ADMIN, owning PARTNER |
| PATCH  | `/api/partners/:id`   | Update a partner profile                      | ADMIN, owning PARTNER |
| DELETE | `/api/partners/:id`   | Delete a partner profile                      | ADMIN, owning PARTNER |

### Categories and amenities

| Method | Endpoint              | Description            | Access |
| ------ | --------------------- | ---------------------- | ------ |
| POST   | `/api/categories`     | Create a category      | ADMIN  |
| GET    | `/api/categories`     | List active categories | Public |
| GET    | `/api/categories/:id` | Get an active category | Public |
| PATCH  | `/api/categories/:id` | Update a category      | ADMIN  |
| DELETE | `/api/categories/:id` | Soft delete a category | ADMIN  |
| POST   | `/api/amenities`      | Create an amenity      | ADMIN  |
| GET    | `/api/amenities`      | List active amenities  | Public |
| GET    | `/api/amenities/:id`  | Get an active amenity  | Public |
| PATCH  | `/api/amenities/:id`  | Update an amenity      | ADMIN  |
| DELETE | `/api/amenities/:id`  | Soft delete an amenity | ADMIN  |

### Partner hotels

| Method | Endpoint                               | Description                           | Access  |
| ------ | -------------------------------------- | ------------------------------------- | ------- |
| POST   | `/api/hotels`                          | Create a hotel draft                  | PARTNER |
| GET    | `/api/hotels/my`                       | List the partner's hotels             | PARTNER |
| GET    | `/api/hotels/my/:id`                   | Get one owned hotel                   | PARTNER |
| PATCH  | `/api/hotels/:id`                      | Update a draft or rejected hotel      | PARTNER |
| DELETE | `/api/hotels/:id`                      | Soft delete a draft or rejected hotel | PARTNER |
| POST   | `/api/hotels/:id/submit`               | Submit for approval                   | PARTNER |
| POST   | `/api/hotels/:id/cancel-submission`    | Return a pending hotel to draft       | PARTNER |
| PUT    | `/api/hotels/:id/amenities`            | Replace all hotel amenities           | PARTNER |
| POST   | `/api/hotels/:id/amenities`            | Add amenities                         | PARTNER |
| DELETE | `/api/hotels/:id/amenities/:amenityId` | Remove one amenity association        | PARTNER |

### Hotel moderation

| Method | Endpoint                        | Description                | Access |
| ------ | ------------------------------- | -------------------------- | ------ |
| GET    | `/api/admin/hotels`             | List hotels for moderation | ADMIN  |
| GET    | `/api/admin/hotels/:id`         | Get moderation details     | ADMIN  |
| POST   | `/api/admin/hotels/:id/approve` | Approve a pending hotel    | ADMIN  |
| POST   | `/api/admin/hotels/:id/reject`  | Reject with a reason       | ADMIN  |
| POST   | `/api/admin/hotels/:id/suspend` | Suspend an approved hotel  | ADMIN  |
| POST   | `/api/admin/hotels/:id/restore` | Restore a suspended hotel  | ADMIN  |

### Public hotels

| Method | Endpoint                      | Description                                   | Access |
| ------ | ----------------------------- | --------------------------------------------- | ------ |
| GET    | `/api/hotels`                 | List and filter approved hotels               | Public |
| GET    | `/api/hotels/search`          | Search approved hotels with stay requirements | Public |
| GET    | `/api/hotels/:slug`           | Get an approved hotel by slug                 | Public |
| GET    | `/api/hotels/:slug/amenities` | Active amenities of an approved hotel         | Public |

### Hotel and room images

| Method | Endpoint                                             | Description                    | Access                                     |
| ------ | ---------------------------------------------------- | ------------------------------ | ------------------------------------------ |
| GET    | `/api/hotels/:hotelId/images`                        | List hotel images              | Public; Bearer adds owner/admin visibility |
| POST   | `/api/hotels/:hotelId/images`                        | Add a hotel image              | PARTNER owner, ADMIN                       |
| PATCH  | `/api/hotels/:hotelId/images/:imageId`               | Update URL or display order    | PARTNER owner, ADMIN                       |
| PATCH  | `/api/hotels/:hotelId/images/:imageId/thumbnail`     | Set the hotel thumbnail        | PARTNER owner, ADMIN                       |
| DELETE | `/api/hotels/:hotelId/images/:imageId`               | Delete a hotel image           | PARTNER owner, ADMIN                       |
| POST   | `/api/hotels/:hotelId/rooms/:roomId/images`          | Add a room image               | PARTNER                                    |
| GET    | `/api/hotels/:hotelId/rooms/:roomId/images`          | List room images               | PARTNER                                    |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId/images/reorder`  | Reorder room images atomically | PARTNER                                    |
| GET    | `/api/hotels/:hotelId/rooms/:roomId/images/:imageId` | Get a room image               | PARTNER                                    |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId/images/:imageId` | Update a room image            | PARTNER                                    |
| DELETE | `/api/hotels/:hotelId/rooms/:roomId/images/:imageId` | Soft delete a room image       | PARTNER                                    |

### Rooms

| Method | Endpoint                                        | Description                                 | Access  |
| ------ | ----------------------------------------------- | ------------------------------------------- | ------- |
| POST   | `/api/hotels/:hotelId/rooms`                    | Create a room type                          | PARTNER |
| GET    | `/api/hotels/:hotelId/rooms`                    | List room types of an owned hotel           | PARTNER |
| GET    | `/api/hotels/:hotelId/rooms/:roomId`            | Get a room type                             | PARTNER |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId`            | Update a room type                          | PARTNER |
| DELETE | `/api/hotels/:hotelId/rooms/:roomId`            | Soft delete a room type                     | PARTNER |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId/activate`   | Activate a room type                        | PARTNER |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId/deactivate` | Deactivate a room type                      | PARTNER |
| GET    | `/api/public/hotels/:hotelId/rooms`             | List active room types of an approved hotel | Public  |
| GET    | `/api/public/hotels/:hotelId/rooms/:roomId`     | Get an active room type                     | Public  |

### Inventory and availability

| Method | Endpoint                                                      | Description                                    | Access  |
| ------ | ------------------------------------------------------------- | ---------------------------------------------- | ------- |
| POST   | `/api/hotels/:hotelId/rooms/:roomId/inventories`              | Create inventory for one date                  | PARTNER |
| POST   | `/api/hotels/:hotelId/rooms/:roomId/inventories/bulk`         | Create an inclusive date range                 | PARTNER |
| GET    | `/api/hotels/:hotelId/rooms/:roomId/inventories`              | List inventory, optionally by date range       | PARTNER |
| GET    | `/api/hotels/:hotelId/rooms/:roomId/inventories/date/:date`   | Get inventory for one date                     | PARTNER |
| GET    | `/api/hotels/:hotelId/rooms/:roomId/inventories/:inventoryId` | Get one inventory record                       | PARTNER |
| PATCH  | `/api/hotels/:hotelId/rooms/:roomId/inventories/:inventoryId` | Update quantity, price or closure              | PARTNER |
| DELETE | `/api/hotels/:hotelId/rooms/:roomId/inventories/:inventoryId` | Soft delete an unreserved record               | PARTNER |
| GET    | `/api/public/hotels/:hotelId/rooms/:roomId/availability`      | Daily public availability                      | Public  |
| POST   | `/api/availability/check`                                     | Stay-level availability for several room types | Public  |

### Bookings

| Method | Endpoint                                        | Description                    | Access                |
| ------ | ----------------------------------------------- | ------------------------------ | --------------------- |
| POST   | `/api/bookings`                                 | Create a booking               | CUSTOMER              |
| POST   | `/api/bookings/quote`                           | Price and availability preview | CUSTOMER              |
| GET    | `/api/bookings/my`                              | List own bookings              | CUSTOMER              |
| GET    | `/api/bookings/:id`                             | Get one own booking            | CUSTOMER              |
| POST   | `/api/bookings/:id/cancel`                      | Cancel an eligible booking     | CUSTOMER              |
| GET    | `/api/bookings/:bookingId/items`                | List booking items             | CUSTOMER owner, ADMIN |
| GET    | `/api/bookings/:bookingId/items/:itemId`        | Get one booking item           | CUSTOMER owner, ADMIN |
| GET    | `/api/bookings/:bookingId/items/:itemId/nights` | List nightly price snapshots   | CUSTOMER owner, ADMIN |

### Partner bookings and payments

| Method | Endpoint                                                            | Description                       | Access  |
| ------ | ------------------------------------------------------------------- | --------------------------------- | ------- |
| GET    | `/api/partner/bookings`                                             | List bookings of owned hotels     | PARTNER |
| GET    | `/api/partner/bookings/:id`                                         | Get one booking of an owned hotel | PARTNER |
| POST   | `/api/partner/bookings/:id/cancel`                                  | Cancel an eligible booking        | PARTNER |
| GET    | `/api/partner/bookings/:bookingId/payments`                         | List payments of an owned booking | PARTNER |
| POST   | `/api/partner/bookings/:bookingId/payments/:paymentId/confirm-cash` | Record cash collection            | PARTNER |

### Admin bookings and payments

| Method | Endpoint                                                          | Description                      | Access |
| ------ | ----------------------------------------------------------------- | -------------------------------- | ------ |
| GET    | `/api/admin/bookings`                                             | List all bookings                | ADMIN  |
| GET    | `/api/admin/bookings/:id`                                         | Get any booking                  | ADMIN  |
| PATCH  | `/api/admin/bookings/:id/status`                                  | Apply `CANCELLED` or `COMPLETED` | ADMIN  |
| GET    | `/api/admin/bookings/:bookingId/payments`                         | List payments of any booking     | ADMIN  |
| POST   | `/api/admin/bookings/:bookingId/payments/:paymentId/confirm-cash` | Record cash collection           | ADMIN  |

### Payments

| Method | Endpoint                            | Description                | Access                     |
| ------ | ----------------------------------- | -------------------------- | -------------------------- |
| POST   | `/api/bookings/:bookingId/payments` | Initiate a payment attempt | CUSTOMER                   |
| GET    | `/api/bookings/:bookingId/payments` | List payment attempts      | CUSTOMER owner, ADMIN      |
| GET    | `/api/payments/:id`                 | Get one payment            | CUSTOMER owner, ADMIN      |
| POST   | `/api/payments/stripe/webhook`      | Stripe Checkout webhook    | Public, signature required |
| POST   | `/api/payments/momo/callback`       | MoMo IPN callback          | Public, signature required |

### Cancellation policies and rules

| Method | Endpoint                                               | Description                          | Access |
| ------ | ------------------------------------------------------ | ------------------------------------ | ------ |
| GET    | `/api/cancellation-policies/active`                    | Get the active global policy         | Public |
| POST   | `/api/cancellation-policies`                           | Create a policy with rules           | ADMIN  |
| GET    | `/api/cancellation-policies`                           | List policies                        | ADMIN  |
| GET    | `/api/cancellation-policies/:id`                       | Get a policy                         | ADMIN  |
| PATCH  | `/api/cancellation-policies/:id`                       | Update a policy and replace rules    | ADMIN  |
| POST   | `/api/cancellation-policies/:id/activate`              | Activate a policy                    | ADMIN  |
| DELETE | `/api/cancellation-policies/:id`                       | Soft delete an inactive policy       | ADMIN  |
| GET    | `/api/admin/cancellation-policies/:policyId/rules`     | List rules                           | ADMIN  |
| POST   | `/api/admin/cancellation-policies/:policyId/rules`     | Add a rule                           | ADMIN  |
| GET    | `/api/admin/cancellation-policies/:policyId/rules/:id` | Get a rule                           | ADMIN  |
| PATCH  | `/api/admin/cancellation-policies/:policyId/rules/:id` | Update a rule                        | ADMIN  |
| DELETE | `/api/admin/cancellation-policies/:policyId/rules/:id` | Remove a rule except the 0-hour rule | ADMIN  |

### Refunds

| Method | Endpoint                           | Description                                  | Access                              |
| ------ | ---------------------------------- | -------------------------------------------- | ----------------------------------- |
| GET    | `/api/refunds`                     | List refunds                                 | ADMIN                               |
| GET    | `/api/refunds/:id`                 | Get one refund                               | CUSTOMER/PARTNER with access, ADMIN |
| GET    | `/api/bookings/:bookingId/refunds` | List refunds of an accessible booking        | CUSTOMER/PARTNER with access, ADMIN |
| POST   | `/api/refunds/:id/confirm`         | Confirm a manual CASH payout                 | ADMIN                               |
| POST   | `/api/refunds/:id/retry`           | Retry a failed or pending refund             | ADMIN                               |
| POST   | `/api/refunds/:id/refresh`         | Reconcile an online refund with its provider | ADMIN                               |

### Reviews

| Method | Endpoint                               | Description                         | Access   |
| ------ | -------------------------------------- | ----------------------------------- | -------- |
| POST   | `/api/reviews`                         | Review a completed stay             | CUSTOMER |
| GET    | `/api/reviews/my`                      | List own reviews                    | CUSTOMER |
| GET    | `/api/reviews/:id`                     | Get an own review                   | CUSTOMER |
| PATCH  | `/api/reviews/:id`                     | Update rating or comment            | CUSTOMER |
| DELETE | `/api/reviews/:id`                     | Soft delete an own review           | CUSTOMER |
| GET    | `/api/hotels/:hotelId/reviews`         | Public reviews of an approved hotel | Public   |
| GET    | `/api/hotels/:hotelId/reviews/summary` | Rating summary of an approved hotel | Public   |
| GET    | `/api/partner/hotels/:hotelId/reviews` | Reviews of an owned hotel           | PARTNER  |
| GET    | `/api/partner/reviews/:id`             | Get a review of an owned hotel      | PARTNER  |
| PATCH  | `/api/partner/reviews/:id/reply`       | Create or update a partner reply    | PARTNER  |
| GET    | `/api/admin/reviews`                   | List reviews for moderation         | ADMIN    |
| GET    | `/api/admin/reviews/:id`               | Get review details                  | ADMIN    |
| DELETE | `/api/admin/reviews/:id`               | Soft delete a review                | ADMIN    |

### Media and dashboards

| Method | Endpoint                 | Description                                           | Access                                                      |
| ------ | ------------------------ | ----------------------------------------------------- | ----------------------------------------------------------- |
| POST   | `/api/media/images`      | Upload one image (`multipart/form-data`)              | Bearer; `HOTEL_IMAGE`/`ROOM_IMAGE` require PARTNER or ADMIN |
| GET    | `/api/admin/dashboard`   | Platform statistics for an optional `from`/`to` range | ADMIN                                                       |
| GET    | `/api/partner/dashboard` | Partner statistics for owned hotels                   | PARTNER                                                     |

</details>

## Authentication and Authorization

- **Scheme:** Bearer JWT. Password hashing uses bcrypt with 10 rounds by default (`SALT_ROUNDS`).
- **Access token:** signed with `JWT_SECRET`, lifetime `JWT_EXPIRES_IN`; carries `sub`, `email`, `name`, `roles[]` and `jti`.
- **Refresh token:** signed with `JWT_REFRESH_SECRET`, lifetime `JWT_REFRESH_EXPIRES_IN`; a SHA-256 hash is stored in `refresh_tokens` with `expires_at` and `revoked_at`. Refresh rotates the token and revokes the previous row inside a transaction.
- **Revocation:** the JWT strategy rejects tokens whose `jti` is present in Redis (`blacklist:jti:<jti>`). Logout writes the access token `jti` with the remaining TTL and revokes the refresh-token row.
- **User state:** refresh checks `users.is_active`; the access-token strategy does not re-query the database on every request.
- **Global guards:** `JwtAuthGuard` (default-deny, `@Public()` to opt out) and `RolesGuard` (any-of `@Roles(...)`). `@OptionalAuth()` allows anonymous access but still verifies a supplied Bearer token.
- **Roles:** `ADMIN`, `PARTNER`, `CUSTOMER`. A user can hold several roles through `user_roles`.
- **Resource ownership:** partner endpoints resolve the partner profile from the JWT and filter by owned hotels. Admin endpoints are unrestricted. Unauthorized resource reads return `404` so ids cannot be enumerated.

Authentication proves identity; authorization decides the action. Both are enforced: route-level guard first, service-level ownership and state checks second.

## Database Design

PostgreSQL with TypeORM. Every entity extends a base with a UUID primary key, `created_at`, `updated_at` and soft-delete `deleted_at` (except append-only `booking_status_history`). Entities are discovered with `autoLoadEntities: true`.

### Entities

| Table                       | Responsibility                            | Notable constraints                                                      |
| --------------------------- | ----------------------------------------- | ------------------------------------------------------------------------ |
| `users`                     | Accounts, roles relation, profile fields  | `password_hash` is `select: false`; soft delete                          |
| `roles`                     | `ADMIN`, `PARTNER`, `CUSTOMER`            | Seeded by `RoleSeeder`                                                   |
| `user_roles`                | Many-to-many join table                   | `user_id`, `role_id`                                                     |
| `refresh_tokens`            | Hashed refresh tokens                     | `token_hash`, `expires_at`, `revoked_at`                                 |
| `oauth_accounts`            | Linked Google identities                  | Unique `(provider, provider_account_id)`                                 |
| `partner_profiles`          | Partner business data                     | Unique `user_id`                                                         |
| `amenity_categories`        | Amenity grouping                          | Unique active `slug` (partial index)                                     |
| `amenities`                 | Amenity catalog, English/Vietnamese names | FK to category (`RESTRICT`)                                              |
| `hotels`                    | Hotel data and lifecycle                  | Unique active `slug`; partner FK `RESTRICT`                              |
| `hotel_amenities`           | Hotel ↔ amenity join                      | Composite association                                                    |
| `hotel_images`              | Hotel gallery                             | Partial unique index for one thumbnail per hotel                         |
| `room_types`                | Room types per hotel                      | Index on `hotel_id`; FK `CASCADE`                                        |
| `room_images`               | Room type gallery                         | Index `(room_type_id, display_order)`                                    |
| `room_inventories`          | Daily stock and price                     | Unique `(room_type_id, date)`; check constraints on quantities and price |
| `bookings`                  | Booking header, totals, policy snapshot   | Unique `booking_code`; indexes on customer, status/expiry, policy        |
| `booking_items`             | Booked room type and totals               | Indexes on `booking_id`, `room_type_id`                                  |
| `booking_item_nights`       | Immutable nightly prices                  | Unique `(booking_item_id, stay_date)`                                    |
| `booking_status_history`    | Append-only status audit                  | Index `(booking_id, created_at)`                                         |
| `payments`                  | Payment attempts                          | Indexes on booking, status, provider/transaction references              |
| `refunds`                   | Refund lifecycle                          | Unique `idempotency_key`; check `amount > 0`                             |
| `reviews`                   | Stay reviews and replies                  | Unique `booking_id`; check rating 1–5                                    |
| `cancellation_policies`     | Global policy versions                    | Partial unique index: only one active                                    |
| `cancellation_policy_rules` | Hour thresholds and refund percentages    | Unique `(policy_id, hours_before_checkin)`; checks 0–100 and hours ≥ 0   |

### Entity relationship diagram

```mermaid
erDiagram
    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar phone
        text avatar_url
        boolean is_email_verified
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ROLES {
        uuid id PK
        varchar name UK
        text description
    }

    USER_ROLES {
        uuid user_id PK, FK
        uuid role_id PK, FK
        timestamptz assigned_at
    }

    PARTNER_PROFILES {
        uuid id PK
        uuid user_id FK
        varchar business_name
        varchar business_phone
        varchar business_email
        varchar tax_code
        timestamptz created_at
        timestamptz updated_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        varchar token_hash
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    OAUTH_ACCOUNTS {
        uuid id PK
        uuid user_id FK
        varchar provider
        varchar provider_account_id
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    HOTELS {
        uuid id PK
        uuid partner_id FK
        uuid approved_by FK
        varchar name
        varchar slug UK
        text description
        varchar hotel_type
        smallint star_rating
        varchar address
        varchar ward
        varchar district
        varchar city
        varchar country
        decimal latitude
        decimal longitude
        time check_in_time
        time check_out_time
        varchar status
        text rejection_reason
        timestamptz approved_at
        timestamptz created_at
        timestamptz updated_at
    }

    HOTEL_IMAGES {
        uuid id PK
        uuid hotel_id FK
        text image_url
        boolean is_thumbnail
        int display_order
        timestamptz created_at
    }

    AMENITY_CATEGORIES {
        uuid id PK
        varchar name_en
        varchar name_vi
        varchar slug UK
        varchar icon
        int display_order
        timestamptz created_at
        timestamptz updated_at
    }

    AMENITIES {
        uuid id PK
        uuid category_id FK
        varchar name_en
        varchar name_vi
        varchar slug UK
        varchar icon
        timestamptz created_at
        timestamptz updated_at
    }

    HOTEL_AMENITIES {
        uuid hotel_id PK, FK
        uuid amenity_id PK, FK
    }

    ROOM_TYPES {
        uuid id PK
        uuid hotel_id FK
        varchar name
        text description
        smallint max_adults
        smallint max_children
        varchar bed_type
        decimal room_size
        int total_rooms
        decimal base_price
        char currency
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ROOM_IMAGES {
        uuid id PK
        uuid room_type_id FK
        text image_url
        int display_order
    }

    ROOM_INVENTORIES {
        uuid id PK
        uuid room_type_id FK
        date date
        int total_rooms
        int reserved_rooms
        decimal price_per_night
        boolean is_closed
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKINGS {
        uuid id PK
        varchar booking_code UK
        uuid customer_id FK
        varchar status
        date check_in_date
        date check_out_date
        smallint adults
        smallint children
        varchar guest_name
        varchar guest_email
        varchar guest_phone
        decimal subtotal
        decimal discount_amount
        decimal total_amount
        char currency
        text special_requests
        timestamptz expires_at
        timestamptz confirmed_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKING_ITEMS {
        uuid id PK
        uuid booking_id FK
        uuid room_type_id FK
        varchar room_name_snapshot
        int quantity
        smallint adults
        smallint children
        decimal unit_price_snapshot
        decimal subtotal
        timestamptz created_at
    }

    BOOKING_ITEM_NIGHTS {
        uuid id PK
        uuid booking_item_id FK
        date stay_date
        decimal unit_price
        int quantity
        decimal subtotal
    }

    BOOKING_STATUS_HISTORY {
        uuid id PK
        uuid booking_id FK
        uuid changed_by FK
        varchar old_status
        varchar new_status
        text note
        timestamptz created_at
    }

    PAYMENTS {
        uuid id PK
        uuid booking_id FK
        decimal amount
        char currency
        varchar payment_method
        varchar status
        varchar transaction_reference
        timestamptz paid_at
        timestamptz failed_at
        timestamptz created_at
        timestamptz updated_at
    }

    REVIEWS {
        uuid id PK
        uuid booking_id FK
        uuid customer_id FK
        uuid hotel_id FK
        smallint rating
        text comment
        text partner_reply
        timestamptz replied_at
        timestamptz created_at
        timestamptz updated_at
    }

    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : assigned_to
    USERS ||--o| PARTNER_PROFILES : owns
    USERS ||--o{ REFRESH_TOKENS : has
    USERS ||--o{ OAUTH_ACCOUNTS : links
    USERS ||--o{ HOTELS : approves
    PARTNER_PROFILES ||--o{ HOTELS : manages

    HOTELS ||--o{ HOTEL_IMAGES : contains
    AMENITY_CATEGORIES ||--o{ AMENITIES : contains
    HOTELS ||--o{ HOTEL_AMENITIES : has
    AMENITIES ||--o{ HOTEL_AMENITIES : selected_in
    HOTELS ||--o{ ROOM_TYPES : offers
    ROOM_TYPES ||--o{ ROOM_IMAGES : contains
    ROOM_TYPES ||--o{ ROOM_INVENTORIES : tracks

    USERS ||--o{ BOOKINGS : creates
    BOOKINGS ||--|{ BOOKING_ITEMS : contains
    ROOM_TYPES ||--o{ BOOKING_ITEMS : booked_as
    BOOKING_ITEMS ||--|{ BOOKING_ITEM_NIGHTS : snapshots
    BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : tracks
    USERS ||--o{ BOOKING_STATUS_HISTORY : changes
    BOOKINGS ||--o{ PAYMENTS : receives

    BOOKINGS ||--o| REVIEWS : reviewed_in
    USERS ||--o{ REVIEWS : writes
    HOTELS ||--o{ REVIEWS : receives
```

Column highlights that matter to booking correctness:

- `bookings.cancellation_policy_snapshot` (`jsonb`) copies the policy rules at creation.
- `bookings.cancellation_fee` and `refundable_amount` store the calculated cancellation amounts together.
- `payments.provider_reference` matches provider callbacks; `payments.transaction_reference` holds the provider transaction id.
- `refunds.idempotency_key` is unique and stable per cancellation/payment pair.
- `room_inventories` blocks invalid stock with database checks: `reserved_rooms >= 0`, `total_rooms >= 0`, `reserved_rooms <= total_rooms`, `price_per_night >= 0`.

### Transactions and consistency

| Operation            | Mechanism                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Booking creation     | One transaction; inventory rows locked with `pessimistic_write`; booking, items, nights and history written together   |
| Concurrent bookings  | Serialized by the inventory row lock, then `reserved_rooms + qty > total_rooms` is rejected                            |
| Cancellation         | Booking row locked; refunds created, inventory released, status changed in one transaction                             |
| Payment confirmation | Payment and booking rows locked; duplicate callbacks return the existing success                                       |
| Refund allocation    | Successful payment rows locked; already reserved refunds subtracted before allocating                                  |
| Inventory updates    | Row lock; capacity and reservation invariants rechecked                                                                |
| Duplicate protection | Unique indexes on booking code, inventory date, review booking, refund idempotency key, active policy, hotel thumbnail |

There is no distributed lock and no serializable isolation. Correctness relies on PostgreSQL row locks, unique indexes and short transactions. Provider calls happen outside the short reservation transactions for refunds.

## Validation and Error Handling

- Global pipe: `I18nValidationPipe({ transform: true, whitelist: true })`. Unknown body properties are removed, and validation messages are translated.
- DTOs use `class-validator` with `class-transformer` for numeric conversion and nested item arrays.
- Calendar dates use a custom `@IsCalendarDate` decorator; money and price fields use decimal string patterns.
- Business rules are enforced again in services, so direct service callers cannot bypass DTO checks.
- There is no global exception filter. Successful responses use `TransformInterceptor`; errors use Nest's default body (`statusCode`, `message`, `error`) with translated messages from `src/i18n`.
- Supported locales: `en` and `vi`, resolved from `Accept-Language`; default `en`.
- HTTP status conventions: `201` for creation, `200` for reads and state actions decorated with `@HttpCode(OK)`, `204` for the MoMo IPN acknowledgement, `400` validation/business rule, `401` authentication, `403` role, `404` missing or inaccessible resource, `409` conflict, `413` oversized upload, `502` upstream media failure.

## File and Media Management

- `POST /api/media/images` accepts `multipart/form-data` with one `file` part and a `purpose` part (`AVATAR`, `HOTEL_IMAGE`, `ROOM_IMAGE`).
- Limits: one file, maximum 10 MB, JPEG/PNG/WebP only. The server also checks magic bytes for the declared MIME type.
- Files are uploaded server-side to ImageKit folders under `booking-hotel/avatars`, `booking-hotel/hotels` and `booking-hotel/rooms`.
- `AVATAR` is open to any authenticated user; hotel and room purposes require `PARTNER` or `ADMIN`.
- The endpoint returns the CDN `url` (plus ImageKit metadata). The URL is then attached to a profile, hotel image or room image through the normal endpoints, where ownership is checked again.
- Images are removed by soft-deleting the image record; the file itself is not deleted from ImageKit by this API.
- Inline request-body images are not accepted; only URLs produced by this upload flow are stored.

## Available Scripts

| Command                       | Description                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm build`                  | Compile with `nest build` to `dist/`                                                                   |
| `pnpm start`                  | Start without watch mode                                                                               |
| `pnpm dev` / `pnpm start:dev` | Start with watch mode                                                                                  |
| `pnpm start:debug`            | Start in debug + watch mode                                                                            |
| `pnpm start:prod`             | Run the compiled build (`node dist/main`)                                                              |
| `pnpm format`                 | Format `src` and `test` with Prettier                                                                  |
| `pnpm lint`                   | Run type-aware Oxlint on `src` and `test`                                                              |
| `pnpm test`                   | Run all unit tests with Vitest                                                                         |
| `pnpm test:watch`             | Run Vitest in watch mode                                                                               |
| `pnpm test:cov`               | Run tests with V8 coverage                                                                             |
| `pnpm test:debug`             | Run Vitest with the inspector and no file parallelism                                                  |
| `pnpm test:e2e`               | Run `*.e2e-spec.ts` with `vitest.config.e2e.ts`                                                        |
| `pnpm seed` / `pnpm db:seed`  | Run the main typeorm-extension seeder                                                                  |
| `pnpm migration:run`          | Build, then run pending migrations                                                                     |
| `pnpm migration:revert`       | Build, then revert the last migration                                                                  |
| `pnpm migration:show`         | Build, then show migration status                                                                      |
| `pnpm deploy`                 | `nest deploy` (platform deployment integration; no deployment target is configured in this repository) |

Development and production differ in three ways: watch mode vs compiled output, `synchronize` enabled only for `NODE_ENV=development`, and cron jobs disabled unless `ENABLE_CRON=true`.

## Testing

- Framework: Vitest 4 with globals enabled; `*.spec.ts` files are discovered from the repository root.
- Unit and integration-style tests sit beside the code, for example `bookings.service.spec.ts`, `bookings.integration.spec.ts`, `room-inventories.service.spec.ts`, `refunds.service.spec.ts`, `hotel-images.service.spec.ts`, `seed.utils.spec.ts`.
- There are **81 spec files** in `src/` and `test/`. Many cover real business rules: pricing snapshots, cancellation eligibility, refund allocation, inventory limits, hotel lifecycle, review eligibility, dashboards and i18n.
- End-to-end tests use Supertest against `AppModule`: `test/app.e2e-spec.ts`, `test/i18n.e2e-spec.ts`, `test/swagger.e2e-spec.ts`. These boot the real module graph, so they need PostgreSQL, Redis and the required environment variables. They are narrow checks (root route, translated 404, Swagger path registration), not full workflows.
- Mocking uses `vi.fn()`; Nest testing uses `Test.createTestingModule`.
- `pnpm test` needs no database. `pnpm test:e2e` needs the configured infrastructure.

Commands:

```bash
pnpm test
pnpm test:watch
pnpm test:cov
pnpm test:e2e
```

## Code Quality and Conventions

- ESM project: relative imports end in `.js`, and `import.meta.dirname` replaces `__dirname`.
- TypeScript is strict, targets ES2023, uses `nodenext` module resolution and decorator metadata.
- Linting is Oxlint (`oxlint --type-aware src/ test/`) with `typescript/no-floating-promises` as an error and `no-explicit-any` disabled. Prettier uses single quotes and trailing commas.
- Naming: files use kebab-case; entities end in `.entity.ts`; DTOs end in `.dto.ts`; tests use `.spec.ts`; controllers, services and modules follow Nest suffixes. Database columns are snake_case; API payloads are snake_case.
- One module per business area, with controllers for routing, services for rules and transactions, and DTOs for contracts.
- Global guards are registered once in `AuthModule`; new routes are protected by default. Use `@Public()` only for genuinely public routes.
- Errors are thrown as Nest exceptions with i18n keys; never return ad-hoc error objects.
- Money is handled as decimal strings and integer minor units, never floating point.
- No Husky, Commitlint or branch-naming configuration exists in the repository. CI runs on `main` and `develop`.

## CI/CD

`.github/workflows/ci.yml` runs on pushes and pull requests to `main` and `develop`:

1. Checkout.
2. Set up pnpm `10.30.2`.
3. Set up Node.js `24` with pnpm cache.
4. `pnpm install --frozen-lockfile`.
5. `pnpm lint`.
6. `pnpm exec tsc --noEmit`.
7. `pnpm test` (unit tests).
8. `pnpm build`.

CI does **not** start PostgreSQL or Redis, does not run `pnpm test:e2e`, and has no deployment job. There is no separate release workflow in the repository.

## Deployment

No deployment configuration (Dockerfile, Kubernetes manifests, platform config) is included. A production deployment must provide the following:

1. **Database:** provision PostgreSQL and create the database. Set `NODE_ENV` to a non-development value so `synchronize` stays off, and prepare the schema with `pnpm migration:run` after the base schema exists.
2. **Redis:** provision Redis; the app connects at boot and uses it for token revocation.
3. **External services:** create a Google OAuth client, an ImageKit account, and Stripe and/or MoMo credentials if those methods are enabled.
4. **Environment:** set every required variable from the tables above; keep secrets out of the repository.
5. **Build and start:**

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start:prod
```

6. **Networking:** put the API behind TLS and a reverse proxy. Update CORS in `src/main.ts` if the frontend origin is not `http://localhost:3000`.
7. **Webhooks:** register the public Stripe webhook URL (`/api/payments/stripe/webhook`) and the MoMo IPN URL (`/api/payments/momo/callback`) with the deployed host.

Production considerations, as currently implemented:

- Schema synchronization is disabled outside `development`.
- Database SSL is **not** configured; `data-source.ts` contains a commented Supabase/`DATABASE_URL` example with `ssl: { rejectUnauthorized: false }`, but it is not active.
- CORS is hard-coded to `http://localhost:3000`.
- Cron jobs are off unless `ENABLE_CRON=true`; running several instances with cron enabled means each instance runs the jobs (row locks make individual transitions safe, but there is no scheduler leader election).
- Logging uses Nest's default logger plus startup `console.log`. No structured logging, health/readiness probe or graceful-shutdown hook is configured; `GET /api` is only a plain status string.
- Upload size is capped at 10 MB per image.
- No rate limiting is configured.
- Observe telemetry (`ObserveModule`) is present only as commented code in `app.module.ts`.

Treat these as gaps to close before relying on the service in production.

## Current Scope and Limitations

| Area                             | Status                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------- |
| Authentication and accounts      | Implemented (email/password, refresh rotation, revocation, Google OAuth, profile) |
| Roles and authorization          | Implemented (`ADMIN`, `PARTNER`, `CUSTOMER`; global guards; ownership checks)     |
| Partner and hotel management     | Implemented, including moderation and lifecycle                                   |
| Hotel media                      | Implemented (ImageKit upload, gallery, thumbnail, soft delete)                    |
| Room types and images            | Implemented                                                                       |
| Daily inventory and availability | Implemented                                                                       |
| Bookings, quote, cancellation    | Implemented with transactions and price snapshots                                 |
| Payments (cash, Stripe, MoMo)    | Implemented; online methods require provider credentials and public webhook URLs  |
| Refunds                          | Implemented (policy-based, online and manual cash, retry/reconcile)               |
| Reviews and replies              | Implemented                                                                       |
| Reporting dashboards             | Implemented for admin and partner                                                 |
| Unit tests                       | Broad coverage beside the code                                                    |
| End-to-end tests                 | Present but narrow, and require live infrastructure                               |
| CI                               | Lint, typecheck, unit tests and build only                                        |

## Related Repositories

| Repository                                                                     | Description             |
| ------------------------------------------------------------------------------ | ----------------------- |
| [BookingHotel Frontend](https://github.com/SBPhungNguyen1/booking-hotel-fe-v1) | Next.js web application |
| [BookingHotel Backend](https://github.com/SBPhungNguyen1/booking-hotel-be-v1)  | NestJS REST API         |

## License

This project is currently marked as `UNLICENSED` in `package.json` and does not include a license file.

## Made with Passion

_Built with curiosity, shaped by code, and made to connect_
