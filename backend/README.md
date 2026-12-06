# Sneaker Store API

REST API for a sneaker e-commerce platform: Node.js + TypeScript, Fastify 5, MySQL 8 (Drizzle ORM over `mysql2`) and Redis.

## Quick start

Prerequisites: Node.js 20+ and Docker.

```bash
cd backend
cp .env.example .env          # defaults match docker-compose.yml
docker compose up -d          # MySQL 8.0 + Redis only
npm install
npm run db:migrate            # apply migrations in ./drizzle
npm run db:seed               # 15 sneakers (153 sizes) + admin account
npm run dev                   # http://localhost:4000
```

- Swagger UI: http://localhost:4000/docs. OpenAPI 3.1 JSON: http://localhost:4000/docs/json
- Health: http://localhost:4000/health (runs MySQL `SELECT 1` and Redis `PING`, returns 503 if either is down)
- Seeded admin: `admin@sneakers.local` / `Admin123!ChangeMe` (change via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`)
- `npm run smoke` runs an end-to-end check against the running API: catalog, cart, auth, concurrent checkout, webhooks, rate limits. It uses up your IP's 5/min login/register allowance, so wait a minute before running it again.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with reload (pretty logs) |
| `npm run build` / `npm start` | Compile to `dist/` and run (JSON logs) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` changes |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Upsert seed data (safe to re-run) |
| `npm run smoke` | End-to-end smoke test |

## Layout

```
src/
  app.ts                 Fastify setup: plugins, docs, route registration
  server.ts              Boot, background worker, graceful shutdown
  config/env.ts          Zod-validated environment
  db/                    Drizzle schema, client, migrate + seed scripts
  modules/
    auth/                register, login, refresh rotation, logout, me
    products/            catalog listing/search/filters, detail, admin writes
    cart/                user + guest carts, merge on login
    orders/              checkout (reservation), orders, status flow, reservation sweeper
    payments/            Stripe client + webhook processing
    health/              /health
  shared/
    middleware/          auth guards, rate limiting, error handler, request id
    cache.ts             versioned Redis catalog cache
    errors.ts            AppError + error codes
drizzle/                 SQL migrations (0001 adds the FULLTEXT index)
scripts/smoke-test.ts    end-to-end check
```

## API overview

All routes live under `/api` except `/health` and `/docs`. Errors always have the shape `{ code, message, details?, requestId }`.

| Method & path | Auth | Notes |
| --- | --- | --- |
| `POST /api/auth/register`, `/login` | public | Returns an access token (JWT, 15 min) and sets the `refresh_token` HTTP-only cookie |
| `POST /api/auth/refresh` | cookie | Rotates the refresh token. Reusing an old one revokes the whole session |
| `POST /api/auth/logout`, `GET /api/auth/me` | cookie / bearer | |
| `GET /api/products` | public | `page`, `pageSize`, `q`, `brands`, `sizes`, `minPrice`, `maxPrice`, `inStock`, `sort` |
| `GET /api/products/filters` | public | Brand counts, sizes in stock, price range |
| `GET /api/products/:idOrSlug` | public | Sizes with live availability |
| `POST/PATCH /api/products...` | admin | Create/update products and sizes (invalidates the cache) |
| `GET/POST/PATCH/DELETE /api/cart...` | bearer or guest cookie | Guest carts merge into the account at login |
| `POST /api/cart/merge` | bearer | Folds the signed `guest_session_id` cart into the account and returns the merged cart. Idempotent; the SPA calls it right after login/register |
| `POST /api/checkout` | bearer | Requires `Idempotency-Key`. Reserves stock and returns the order and payment info |
| `GET /api/orders`, `GET /api/orders/:id` | bearer | Customers see their own orders, admins see all |
| `POST /api/orders/:id/cancel` | bearer | Pending orders only. Releases the reservation |
| `PATCH /api/orders/:id/status` | admin | `paid → authenticating → shipped → delivered`, or `cancelled` |
| `POST /api/webhooks/stripe` | Stripe signature | Idempotent payment processing |

Query arrays accept `?brands=Nike,Jordan` or `?brands=Nike&brands=Jordan`. Prices are integer cents.

## How the critical paths work

**Overselling protection (checkout).** Inside one InnoDB transaction the API runs `SELECT ... FROM product_variants WHERE id IN (...) ORDER BY id FOR UPDATE`, checks `stock_quantity - reserved_quantity` against the locked rows, increments `reserved_quantity`, and writes the order. Locking in id order prevents deadlocks between overlapping carts. Deadlocks and lock timeouts are retried. A `CHECK (reserved_quantity <= stock_quantity)` constraint backs this up at the database level. The smoke test fires concurrent checkouts at a size with one pair left and expects exactly one to succeed.

**Idempotency.** `Idempotency-Key` is required. The API first looks for an existing order with that key. Same user and payload: the original order comes back with `200`, `replayed: true` and the header `Idempotent-Replayed: true`. Different payload: `422 IDEMPOTENCY_KEY_REUSED`. While a request is in flight, a Redis `SET NX` lock rejects a parallel duplicate with `409 IDEMPOTENCY_KEY_IN_PROGRESS`, and the `UNIQUE(idempotency_key)` index is the final guarantee.

**Reservations.** A pending order holds stock for `RESERVATION_TTL_MINUTES` (10). A sweeper runs every 60 s, takes a short Redis lock so only one instance sweeps at a time, and releases expired holds with `FOR UPDATE SKIP LOCKED`, so it never blocks a webhook that is processing the same order.

**Payment webhooks.** With Stripe keys set, the raw body is verified against `Stripe-Signature`. The event id is inserted into `payment_events` in the same transaction as its effects, so a redelivery collides on the primary key and changes nothing. `payment_intent.succeeded` checks the amount and currency, locks the order and variants, and decrements `stock_quantity` and `reserved_quantity` together, then sets the order to `paid`. If payment arrives after the hold expired, the order is fulfilled when stock is still free. Otherwise it is flagged for refund, and refunded automatically when Stripe is configured.

**Local dev test mode.** Leave `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` empty. Checkout then returns a mock `pi_dev_…` id and a `devInstructions` string, and the webhook accepts unsigned JSON. To mark an order paid:

```bash
curl -X POST localhost:4000/api/webhooks/stripe -H 'content-type: application/json' -d '{
  "id": "evt_local_1", "type": "payment_intent.succeeded",
  "data": { "object": { "id": "pi_dev_...", "amount_received": 19500, "currency": "usd",
                        "metadata": { "orderId": "<order id>" } } } }'
```

Dev mode refuses to start with `NODE_ENV=production`. To test real signatures locally, use `stripe listen --forward-to localhost:4000/api/webhooks/stripe` and put the printed `whsec_…` in `.env`.

**Catalog cache.** Listing, filter and detail responses are cached in Redis under keys that include a catalog version number. Any stock or price change bumps the version (one `INCR`), which invalidates every cached page at once. That includes admin edits, checkout reservations, payments, cancellations and the sweeper. The `x-cache: HIT|MISS` header shows what happened. If Redis is unavailable, requests are served from MySQL.

**Search.** For queries of 3+ characters, `MATCH(title, brand, sku) AGAINST(... IN BOOLEAN MODE)` runs with each word required and prefix-matched, and results sort by relevance. Shorter queries use `LIKE` with escaped wildcards. docker-compose sets `innodb_ft_min_token_size=2` so tokens like "OG" are indexed.

**Rate limits (Redis, fixed 1-minute window).** Each tier has one shared bucket. `/api/auth/login` and `/register` share 5/min per IP. `/api/auth/refresh`, `/me` and `/logout` share a separate 60/min per IP (`RATE_LIMIT_AUTH_SESSION_PER_MIN`), so silent refresh in the SPA, even from several tabs, never uses up the login allowance. `/api/checkout` and `/api/orders` allow 10/min per user each. `/api/products` allows 120/min per IP. Responses carry `x-ratelimit-*` headers, and requests over the limit get `429 RATE_LIMITED` with `retry-after`. If Redis is down the limiter lets requests through. Limits are configurable in `.env`. Set `TRUST_PROXY=true` behind a reverse proxy so the real client IP is used.

**Security.** Passwords are hashed with Argon2id (19 MiB, t=2). Refresh tokens are opaque, stored as SHA-256 hashes, rotated on use, and sent in an `HttpOnly; SameSite=Strict` cookie scoped to `/api/auth`. Guest carts use a signed cookie. Helmet sets security headers, and CORS allows only `CORS_ORIGIN` (default `http://localhost:5173`) with credentials. Zod validates every body, query, params and header.

**Observability.** Pino writes structured logs, pretty in dev and JSON in production, with authorization and cookie headers redacted. Every request gets an `x-request-id`, either the inbound value or a new UUID. It is echoed on the response and appears as `reqId` on every log line.

## Schema notes

The tables are `users`, `refresh_tokens`, `products`, `product_variants`, `carts`, `cart_items`, `orders`, `order_items` and `payment_events`, all InnoDB with utf8mb4. Beyond the spec:

- `orders` adds `request_hash` for idempotency payload checks, `payment_intent_id`, `reservation_expires_at`, `paid_at`, `cancelled_at`/`cancel_reason` and `currency`.
- `order_items` keeps a snapshot of title, SKU, size and unit price.
- Composite indexes cover the catalog's filter and sort combinations (`is_active` + release date, price, brand + price), size lookups (`size_us, product_id`), order history (`user_id, created_at`) and the sweeper (`status, reservation_expires_at`).

drizzle-kit doesn't model `FULLTEXT`, so that index lives in the hand-written migration `drizzle/0001_products_fulltext.sql`. Run `npm run db:generate` after editing `src/db/schema.ts`.
