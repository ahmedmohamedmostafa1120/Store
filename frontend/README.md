# Sneaker Store frontend

React 19 + TypeScript, Vite, Tailwind CSS v4, React Router and TanStack Query. It runs on local mock data out of the box, or against the `/backend` REST API when `VITE_API_URL` is set.

## Quick start

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173, mock data
```

To use the real API, start the backend (see `../backend/README.md`), then:

```bash
cp .env.example .env.local
# set VITE_API_URL=http://localhost:3000
npm run dev
```

The dev server must stay on port 5173, because that is the backend's default `CORS_ORIGIN`. If `VITE_API_URL` is set but the server can't be reached at startup, the app falls back to mock data for that session and shows a banner saying so.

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
  lib/
    api.ts              API entry point: picks HTTP client or mock layer
    api-contract.ts     StoreApi interface + ApiError
    mock/               mock catalog and in-browser implementation of the backend contract
    catalog.ts          filter model, URL (de)serialisation, server vs browser filtering
    queries.ts          TanStack Query keys and hooks
    sneaker-art.ts      generated studio renders (see below)
```

## How it talks to the backend

- Every call goes through `api` in `src/lib/api.ts`. The HTTP client and the mock layer both implement `StoreApi`, which mirrors the backend's endpoints and response shapes (`ProductSummary`, `ProductDetail`, `Cart`, `Order`, `CheckoutResponse`…). Money is integer cents throughout.
- Auth follows the backend: the access token stays in memory, and the HTTP-only `refresh_token` cookie restores the session on reload. Requests use `credentials: 'include'`, so guest carts (signed `guest_session_id` cookie) work and are merged into the account at sign-in.
- Every `/auth/*` route shares one per-IP limit (5 a minute by default), so the client skips the refresh call for visitors who have never signed in, and reads the user from the token's claims instead of calling `/auth/me`.
- Checkout sends an `Idempotency-Key` per attempt, so a double click or retry returns the same order.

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
