<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

This project is already instrumented. To connect it, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It writes the app key and secret into `.env` and makes every `nest start` script (`start`, `start:dev`, `start:debug`) load it. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand: create an application and an API key at [observe.nestjs.com](https://observe.nestjs.com), and set the pair as `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment the app runs in.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

---

## Hotel Booking API

This repository is a NestJS + TypeORM + PostgreSQL hotel booking backend with
JWT role-based access (`CUSTOMER`, `PARTNER`, `ADMIN`).

### Persistence and migrations

The schema is created by TypeORM synchronize only when `NODE_ENV=development`.
Do not use synchronize for production. Apply migrations instead:

```bash
npm run migration:show
npm run migration:run
npm run migration:revert
```

Migrations execute from the compiled build. The installed `typeorm-extension`
version has no migration CLI, so `src/database/migrate.ts` is the runner.

### Development database seeding

`src/database/seeds/main.seeder.ts` runs every seeder in foreign-key order:
roles, users, extra demo accounts, partner profiles, amenity catalog,
cancellation policy, hotels, room types, inventory, bookings, payments and
reviews. `role.seeder.ts` still runs first; `user.seeder.ts` creates the
admin and the slot-1 partner/customer accounts.

```bash
npm run seed        # or: npm run db:seed
```

The command targets `data-source.ts` and connects with `DB_HOST`, `DB_PORT`,
`DB_USERNAME`, `DB_PASSWORD` and `DB_DATABASE` from `.env`. Demo credentials
are read only from environment variables — nothing is hardcoded in source
and passwords are never logged:

- Admin: `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
- Partners 1–5: `SEED_PARTNER_1_EMAIL` / `SEED_PARTNER_1_PASSWORD` …
  `SEED_PARTNER_5_EMAIL` / `SEED_PARTNER_5_PASSWORD`. Slot 1 falls back to
  the legacy `SEED_PARTNER_EMAIL` / `SEED_PARTNER_PASSWORD` when the numbered
  variables are unset, so existing `.env` files keep working.
- Customers 1–10: `SEED_CUSTOMER_1_EMAIL` / `SEED_CUSTOMER_1_PASSWORD` …
  `SEED_CUSTOMER_10_EMAIL` / `SEED_CUSTOMER_10_PASSWORD`, with the same
  legacy fallback for slot 1 (`SEED_CUSTOMER_EMAIL` / `SEED_CUSTOMER_PASSWORD`).

Copy the variables from `.env.example` into your local `.env` and set a
unique email and password per account before seeding. If any required
variable is missing or empty, the seeder stops before writing anything and
lists every missing variable name (never a value).

Seeded data:

- 5 `PARTNER` accounts (each with a partner profile) and 10 `CUSTOMER`
  accounts, all active and email-verified, passwords hashed with the same
  bcrypt helper used by auth.
- 30 hotels across Ho Chi Minh City (5), Da Nang (4), Ha Noi (4), Nha Trang
  (4), Phu Quoc (4), Da Lat (3), Hoi An (3), Ha Long (2) and Hue (1),
  distributed evenly — 6 hotels per partner. 26 are `APPROVED` (publicly
  visible), 2 are `PENDING_APPROVAL` and 2 are `DRAFT` for dashboard testing.
- 97 room types (at least 3 per hotel) with 2 images each; prices vary by
  city, star rating and room category. `base_price` is stored as a decimal,
  following the existing convention.
- A shared amenity catalog (5 categories, 24 amenities) reused across
  hotels; each hotel links multiple amenities matching its concept. There
  is no room-amenity or favorites table in the schema, so room-level
  amenities and wishlists are not seeded.
- 3–5 hotel images per hotel (`picsum.photos` placeholders; nothing is
  uploaded to ImageKit), check-in/check-out times, and the single active
  cancellation policy that bookings snapshot.
- Daily inventory for every room of approved hotels from 150 days back to
  120 days ahead (covering the required 60–90 future days), with weekend
  pricing and the usual closed/limited-availability test dates.
- 31 bookings (14 `COMPLETED`, 7 `CONFIRMED`, 4 `PENDING`, 4 `CANCELLED`,
  2 `EXPIRED`) with matching payments and one refunded cancellation, plus
  10 reviews on completed stays (5 with partner replies). Four `COMPLETED`
  bookings stay unreviewed so `POST /api/reviews` can be tested. Seeded
  STRIPE payments carry clearly-marked `dev-seed-…` references only; no real
  gateway transaction is fabricated.

Troubleshooting: "Missing required seed environment variables" means one or
more `SEED_PARTNER_<n>_*` / `SEED_CUSTOMER_<n>_*` values are unset or empty
in `.env`; "Refusing to seed" means `NODE_ENV` is not `development`/`test`
or the database name looks like production.

Safety rules:

- The seeder refuses to run unless `NODE_ENV` is `development` or `test`, and it
  refuses a `DB_DATABASE` name that looks like production.
- The normal command never truncates or resets anything. It only adds rows.
- Every seeded row has a stable ID derived from a seed key, and rows are looked
  up before they are written, so a second run creates no duplicates and leaves
  existing rows (including partner price edits) untouched.
- Inventory `reserved_rooms` is derived from the seeded `PENDING` and
  `CONFIRMED` bookings. `COMPLETED`, `CANCELLED` and `EXPIRED` stays hold no
  inventory.
- Images use `picsum.photos` placeholder URLs. Nothing is uploaded to ImageKit.

There is no destructive reset command. To start over, drop and recreate the
empty development database and run `npm run seed` again. Do not run this against
a database that holds data you need.

### Payments

Supported methods: `CASH`, `STRIPE`, `MOMO`.

- CASH: the booking is confirmed at the hotel and the payment stays `PENDING`
  until an owning Partner or an Admin records collection.
- STRIPE: creates a Checkout Session; the booking is confirmed only by a verified
  webhook with a valid signature and matching amount/currency.
- MOMO: creates a signed payment request; the booking is confirmed only by a
  verified IPN callback.

Optional providers are disabled unless `*_ENABLED=true` and their credentials are
set. The application still boots when optional provider configuration is absent.
Never commit real credentials. See `.env.example` for the full list:

```bash
STRIPE_ENABLED=false
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_CURRENCY=VND
STRIPE_SUCCESS_URL=
STRIPE_CANCEL_URL=

MOMO_ENABLED=false
MOMO_PARTNER_CODE=
MOMO_ACCESS_KEY=
MOMO_SECRET_KEY=
MOMO_ENDPOINT=
MOMO_REDIRECT_URL=
MOMO_IPN_URL=
```

Provider callbacks must reach the raw-body endpoints:

- `POST /api/payments/stripe/webhook`
- `POST /api/payments/momo/callback`

Frontend success redirects are never treated as proof of payment.

### Profiles

`ProfilesModule` exposes the personal account of the authenticated user. It
reads and writes the existing `users` table (no `profiles` table exists) and the
user id always comes from the verified JWT:

- `GET /api/profiles/me` — the caller's `id`, `email`, `full_name`, `phone`,
  `avatar_url`, `is_email_verified`, `created_at`, `updated_at`.
- `PATCH /api/profiles/me` — partial update of `full_name`, `phone` and
  `avatar_url` only. Email, password, verification state, account state, roles
  and timestamps are rejected by the global whitelist pipe.

Business information stays in `PartnersModule`.

### ImageKit media uploads

Images are uploaded to [ImageKit](https://imagekit.io) and only their CDN URLs
are stored in the existing `users.avatar_url`, `hotel_images.image_url` and
`room_images.image_url` columns. There is no `media_assets` table and no backend
image proxy: clients render the returned CDN URL directly.

The integration uses the official `@imagekit/nodejs` SDK (v7) and is isolated in
`MediaModule`; other modules never import the SDK.

Set the credentials from the ImageKit dashboard (Developer options → API keys,
and the URL endpoint shown under the media library):

```bash
IMAGEKIT_PUBLIC_KEY=
IMAGEKIT_PRIVATE_KEY=
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/your_imagekit_id
```

`IMAGEKIT_PRIVATE_KEY` is server-side only: never expose it to a frontend build,
nor commit it. The app validates `IMAGEKIT_PRIVATE_KEY` and
`IMAGEKIT_URL_ENDPOINT` at startup, so it fails fast when ImageKit is not
configured.

#### Upload

```http
POST /api/media/images
Authorization: Bearer <token>
Content-Type: multipart/form-data

file=<binary>
purpose=AVATAR | HOTEL_IMAGE | ROOM_IMAGE
```

- `AVATAR` is open to any authenticated user.
- `HOTEL_IMAGE` and `ROOM_IMAGE` require the `PARTNER` or `ADMIN` role.
- JPEG, PNG and WebP only, maximum 10 MB. The MIME type and the file's magic
  bytes are both validated; SVG, HTML, scripts and documents are rejected.
- The backend chooses the folder (`booking-hotel/avatars`,
  `booking-hotel/hotels`, `booking-hotel/rooms`); clients cannot submit a path.

Example:

```bash
curl -X POST http://localhost:3001/api/media/images \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@photo.jpg" \
  -F "purpose=HOTEL_IMAGE"
```

The response `data` contains the ImageKit metadata:

```json
{
  "url": "https://ik.imagekit.io/your_imagekit_id/booking-hotel/hotels/photo.jpg",
  "fileId": "imagekit-file-id",
  "filePath": "/booking-hotel/hotels/photo.jpg",
  "name": "photo.jpg",
  "size": 123456,
  "width": 1200,
  "height": 800,
  "fileType": "image"
}
```

#### Frontend flow

1. Upload through `POST /api/media/images` with the right `purpose`.
2. Keep the returned `url`.
3. Persist it with the owning business API:
   - avatar: `PATCH /api/profiles/me` with `{ "avatar_url": "<url>" }`;
   - hotel: `POST /api/hotels/:hotelId/images` with `{ "image_url": "<url>" }`;
   - room type: `POST /api/hotels/:hotelId/rooms/:roomId/images` with
     `{ "image_url": "<url>" }`.

Those endpoints still enforce Partner ownership of the hotel (and, for rooms,
of the hotel the room type belongs to). Possessing an ImageKit URL never grants
ownership of a hotel or room record.

#### Orphaned files

There is intentionally no `DELETE /api/media/images/:fileId`: the schema stores
only URLs, so the backend cannot prove a file belongs to the resource being
deleted. Removing an image row soft-deletes the record and leaves the ImageKit
file in place. A safe cleanup job would need the `fileId` persisted per row (or a
`media_assets` table) before any deletion API is exposed.

### Main endpoints

- `GET|PATCH /api/profiles/me` — personal profile of the authenticated user.
- `POST /api/media/images` — multipart image upload to ImageKit.
- `GET /api/hotels/search` — stay-aware hotel search.
- `POST /api/availability/check` — aggregate multi-room availability.
- `POST /api/bookings/quote` — price/availability preview.
- `POST /api/bookings/:id/payments` — initiate CASH/Stripe/MoMo payment.
- `GET|POST /api/partner/bookings...` — Partner booking management.
- `GET|PATCH /api/admin/bookings...` — Admin booking management.
- Swagger: `/api-docs`.

### Tests

```bash
npm test            # unit + PostgreSQL integration (integration skips if DB is unreachable)
npm run test:e2e    # HTTP e2e
```

`IMPLEMENTATION_PROGRESS.md` records the current status and known limitations.
