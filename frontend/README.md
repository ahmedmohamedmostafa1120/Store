# Sneaker Store frontend

React 19 + TypeScript, Vite, Tailwind CSS v4, React Router and TanStack Query. In local development it talks to the live `/backend` REST API (Node, MySQL, Redis) through Vite's dev proxy. Demo data is still there behind `VITE_USE_MOCKS=true`.

## Quick start

Start the backend first (MySQL + Redis in Docker, API on port 4000; see `../backend/README.md`):

```bash
cd backend && docker compose up -d && cp .env.example .env && npm install && npm run db:migrate && npm run db:seed && npm run dev
```

Then the frontend:

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173, live API via the /api proxy
```

`.env.development` sets `VITE_API_URL=/api`, so the browser calls `http://localhost:5173/api/...` and Vite forwards `/api` and `/health` to `http://localhost:4000` (change with `API_PROXY_TARGET`). Cookies are then first-party and no CORS preflight is needed. To call the backend directly instead, put `VITE_API_URL=http://localhost:4000` in `.env.development.local`: the backend's CORS allows `http://localhost:5173` with credentials, which is why the dev server is pinned to port 5173.

If the backend isn't running, the app does not fall back to demo data: live screens show their error states and a red banner says the API can't be reached. For demo data, set `VITE_USE_MOCKS=true` in `.env.development.local`.

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check, then production build to `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (filters, URL sync, sizes, checkout validation) |

## Layout

```
src/
  app/                  router, drawer state
  components/
    ui/                 Button, Badge, Drawer, Accordion, Field, Price, Skeleton, ErrorBoundary…
    layout/             Header (search, categories, cart/saved triggers), Footer, mobile nav
  features/
    home/               landing page and rails
    catalog/            /shop: grid, filter sidebar, chips, sort, URL-synced filter state
    product/            /product/:slug: gallery, size selector, accordions, rails
    cart/               cart drawer, optimistic quantity updates, free-shipping bar, promo codes
    checkout/           /checkout: Shipping → Payment → Review with Zod schemas
    account/            /account: auth, order timeline, saved sizes, addresses
    wishlist/           saved drawer
  types/
    api.ts              shared contract with /backend Zod schemas, error codes, cents + images_json helpers
  lib/
    api-client.ts       typed fetch client: base URL, cookies, silent refresh queue, x-request-id
    api.ts              StoreApi over the client (or the mock layer when VITE_USE_MOCKS=true)
    api-contract.ts     StoreApi interface
    mock/               mock catalog and in-browser implementation of the backend contract
    catalog.ts          filter model, URL (de)serialisation, server vs browser filtering
    queries.ts          TanStack Query keys and hooks
    sneaker-art.ts      generated studio renders (see below)
```

## How it talks to the backend

- **Contract.** `src/types/api.ts` mirrors the backend's Zod response schemas and OpenAPI components field for field. The API is camelCase over snake_case columns: every `*_cents` column arrives as an integer `…Cents` field (use `formatCents`, `amountToCents`, never float maths), and `products.images_json` arrives as `images: ProductImage[]` (`normalizeImages` copes with either form). Errors are always `{ code, message, details?, requestId? }`, with `ErrorCode` and the `details` shapes typed.
- **Client.** `src/lib/api-client.ts` sends every request with `credentials: 'include'` and a fresh `x-request-id`, which the backend adopts and logs. Failed calls log `[api] METHOD /api/path -> status CODE (x-request-id …)` and the id is on `ApiError.requestId`, so a browser error can be found in the server log.
- **Auth lifecycle.** The access token lives in memory; the HTTP-only `refresh_token` cookie restores the session on reload. On a 401 the client refreshes once and replays the request. Concurrent requests that fail, or start, while a refresh is running wait for it and then replay with the new token. A Web Lock serialises refreshes across tabs (the backend treats reuse of a rotated refresh token as theft), and a BroadcastChannel shares the new token, logins and logouts between tabs. A refused refresh signs the shopper out.
- **Guest cart.** The guest cart is keyed by the backend's signed, HTTP-only `guest_session_id` cookie (30 days). After login or register the app calls `POST /api/cart/merge` and shows the merged cart; it also merges after a session restore if a guest cart was started meanwhile.
- **Checkout.** Each attempt sends a UUID `Idempotency-Key`, so double clicks and retries replay the same order. A `409 INSUFFICIENT_STOCK` (someone bought the last pair first) lists the short lines in `details.items`; the app refetches the cart and the affected products, outlines the size that ran out in red with the live size run beside it, and lets the shopper switch size, keep what's left or remove the pair before trying again with a new key. Adding to cart can 409 the same way and highlights the size on the product page.

## Features the backend doesn't have yet

These work in the UI and are flagged here so they can move server-side later:

| Feature | Where it lives now |
| --- | --- |
| Silhouette, condition, colorway, "Running" and "Under retail" filters | Applied in the browser (`lib/catalog.ts`). When one is active the client fetches up to 1,000 products and paginates locally. Fine for this catalog; a large one needs query params. |
| Condition (new, no box, used) | Mock data only. API products count as new. |
| Promo codes (`SOLE10`, `WELCOME20`, `FREESHIP`) | Mock mode only. In API mode the input is disabled, so the page never shows a total the server won't charge. |
| Wishlist, saved sizes, address book, recently viewed | `localStorage` |
| Card payment | The payment step validates the card in the browser (Luhn, expiry, CVC) and sends nothing. Wiring Stripe Elements to the `clientSecret` that checkout returns is the next step. Without Stripe keys, the backend leaves orders `pending` until a dev webhook marks them paid. |

## Imagery

Seeded products use placehold.co text tiles. Rather than ship third-party photography, `lib/sneaker-art.ts` draws a brand-free sneaker illustration tinted from each colorway (side, medial, detail and outsole views, all 4:3 on `#F4F4F5`). Any product with a real image URL shows that image instead.
