/**
 * End-to-end smoke test against a running API (`npm run dev`, freshly seeded DB, Stripe keys unset).
 *   npm run smoke            # BASE_URL defaults to http://localhost:4000
 *
 * Covers: health, catalog filters/search/cache, guest cart + merge on register, refresh-token
 * rotation and reuse detection, concurrent checkout for the last pair (no oversell), idempotency
 * replay/conflict, dev-mode payment webhook + dedupe, cancellation, admin status flow, and the
 * /auth rate limits. Note: it uses up the 5/min login/register allowance for your IP.
 */
import { randomUUID } from 'node:crypto';

const BASE = process.env.BASE_URL ?? 'http://localhost:4000';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@sneakers.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!ChangeMe';

let failures = 0;
function check(cond: unknown, label: string, extra?: unknown) {
  if (cond) console.log(`  ok   ${label}`);
  else {
    failures++;
    console.log(`  FAIL ${label}`, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500));
  }
}

type Res = { status: number; body: any; headers: Headers; cookies: string[] };
async function call(method: string, path: string, opts: { body?: unknown; token?: string; cookie?: string; headers?: Record<string, string> } = {}): Promise<Res> {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await fetch(BASE + path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, body, headers: res.headers, cookies: res.headers.getSetCookie() };
}
const cookieValue = (r: Res, name: string) => {
  const c = r.cookies.find((c) => c.startsWith(`${name}=`));
  return c ? c.split(';')[0]! : undefined;
};

const address = { fullName: 'Test Buyer', line1: '1 Market St', city: 'San Francisco', state: 'CA', postalCode: '94105', country: 'us' };

async function main() {
  console.log(`Smoke testing ${BASE}\n`);

  console.log('health');
  const health = await call('GET', '/health');
  check(health.status === 200 && health.body.checks.mysql.status === 'up' && health.body.checks.redis.status === 'up', 'MySQL and Redis are up', health.body);
  check(health.headers.get('x-request-id'), 'x-request-id header present');
  const echoed = await call('GET', '/health', { headers: { 'x-request-id': 'smoke-correlation-123' } });
  check(echoed.headers.get('x-request-id') === 'smoke-correlation-123', 'inbound x-request-id is propagated');

  console.log('\ncatalog');
  const list = await call('GET', '/api/products?pageSize=50');
  check(list.status === 200 && list.body.total === 15, '15 seeded products', list.body.total);
  const again = await call('GET', '/api/products?pageSize=50');
  check(again.headers.get('x-cache') === 'HIT', 'second identical request is a cache HIT');
  const brands = await call('GET', '/api/products?brands=Nike,Jordan&pageSize=50');
  check(brands.status === 200 && brands.body.items.every((p: any) => ['Nike', 'Jordan'].includes(p.brand)) && brands.body.total > 0, 'multi-brand filter');
  const sized = await call('GET', '/api/products?sizes=10,10.5&pageSize=50');
  check(sized.status === 200 && sized.body.items.every((p: any) => p.availableSizes.some((s: number) => s === 10 || s === 10.5)), 'size filter only returns products in stock in those sizes');
  const priced = await call('GET', '/api/products?minPrice=10000&maxPrice=15000&sort=price_asc&pageSize=50');
  const prices = priced.body.items.map((p: any) => p.basePriceCents);
  check(prices.every((p: number) => p >= 10000 && p <= 15000) && prices.join() === [...prices].sort((a: number, b: number) => a - b).join(), 'price range + price_asc sort');
  const ft = await call('GET', '/api/products?q=jordan%20chicago');
  check(ft.status === 200 && ft.body.items[0]?.brand === 'Jordan', 'FULLTEXT search', ft.body.items?.map((i: any) => i.title));
  const short = await call('GET', '/api/products?q=OG');
  check(short.status === 200 && short.body.total >= 1, 'short query uses LIKE fallback', short.body.total);
  const bad = await call('GET', '/api/products?pageSize=1000');
  check(bad.status === 400 && bad.body.code === 'VALIDATION_ERROR', 'invalid query -> 400 VALIDATION_ERROR', bad.body);
  const filters = await call('GET', '/api/products/filters');
  check(filters.status === 200 && filters.body.brands.length >= 5, 'filters facets');
  // Pick a product with at least two sizes that have 2+ pairs available.
  let slug = '';
  let detail: Res | undefined;
  for (const p of list.body.items.filter((p: any) => p.inStock)) {
    const d = await call('GET', `/api/products/${p.slug}`);
    if (d.body.variants.filter((v: any) => v.availableQuantity >= 2).length >= 2) {
      slug = p.slug;
      detail = d;
      break;
    }
  }
  check(detail?.status === 200, 'product detail by slug');
  if (!detail) throw new Error('No product with enough stock; re-run `npm run db:seed`.');
  const missing = await call('GET', '/api/products/does-not-exist');
  check(missing.status === 404 && missing.body.code === 'NOT_FOUND', '404 uses standard error shape');

  const inStockVariants = detail.body.variants.filter((v: any) => v.availableQuantity >= 2);
  const cartVariant = inStockVariants[0];
  const raceVariant = inStockVariants[1];

  console.log('\nguest cart');
  const guestAdd = await call('POST', '/api/cart/items', { body: { variantId: cartVariant.id, quantity: 1 } });
  const guestCookie = cookieValue(guestAdd, 'guest_session_id');
  check(guestAdd.status === 201 && guestAdd.body.itemCount === 1 && guestCookie, 'guest can add to cart (cookie issued)', guestAdd.body);
  const guestCart = await call('GET', '/api/cart', { cookie: guestCookie });
  check(guestCart.body.items.length === 1, 'guest cart persists via cookie');

  console.log('\nauth');
  const email = `buyer-${Date.now()}@example.com`;
  const reg = await call('POST', '/api/auth/register', { body: { email, password: 'Sneakers123' }, cookie: guestCookie });
  check(reg.status === 201 && reg.body.accessToken, 'register', reg.body);
  const refreshCookie = cookieValue(reg, 'refresh_token');
  check(reg.cookies.some((c) => c.startsWith('refresh_token=') && /HttpOnly/i.test(c)), 'refresh token in HTTP-only cookie');
  let token: string = reg.body.accessToken;
  const merged = await call('GET', '/api/cart', { token });
  check(merged.body.items.length === 1, 'guest cart merged into account on register', merged.body);

  const admin = await call('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  check(admin.status === 200 && admin.body.user.role === 'admin', 'admin login', admin.body);
  const adminToken: string = admin.body.accessToken;

  const refreshed = await call('POST', '/api/auth/refresh', { cookie: refreshCookie });
  check(refreshed.status === 200 && refreshed.body.accessToken, 'refresh rotates token');
  const reuse = await call('POST', '/api/auth/refresh', { cookie: refreshCookie });
  check(reuse.status === 401, 'reusing a rotated refresh token is rejected');
  token = refreshed.body.accessToken;

  console.log('\nadmin + cache invalidation');
  const forbidden = await call('PATCH', `/api/products/${detail.body.id}/variants/${raceVariant.id}`, { token, body: { stockQuantity: 1 } });
  check(forbidden.status === 403, 'customer cannot use admin endpoints');
  await call('GET', `/api/products/${slug}`); // warm cache
  const setStock = await call('PATCH', `/api/products/${detail.body.id}/variants/${raceVariant.id}`, { token: adminToken, body: { stockQuantity: 1 } });
  check(setStock.status === 200, 'admin sets stock to 1 (last pair)', setStock.body);
  const afterStock = await call('GET', `/api/products/${slug}`);
  check(
    afterStock.headers.get('x-cache') === 'MISS' && afterStock.body.variants.find((v: any) => v.id === raceVariant.id).availableQuantity === 1,
    'stock update invalidates cached product detail',
  );

  console.log('\nconcurrent checkout for the last pair');
  const N = 6;
  const keys = Array.from({ length: N }, () => randomUUID());
  const results = await Promise.all(
    keys.map((k) =>
      call('POST', '/api/checkout', { token, headers: { 'idempotency-key': k }, body: { shippingAddress: address, items: [{ variantId: raceVariant.id, quantity: 1 }] } }),
    ),
  );
  const wins = results.filter((r) => r.status === 201);
  const losses = results.filter((r) => r.status === 409 && r.body.code === 'INSUFFICIENT_STOCK');
  check(wins.length === 1 && losses.length === N - 1, `exactly 1 of ${N} concurrent checkouts wins`, results.map((r) => r.status));
  const winner = wins[0]!;
  const winKey = keys[results.indexOf(winner)]!;
  const order = winner.body.order;
  check(order.status === 'pending' && order.reservationExpiresAt, 'order is pending with a reservation expiry');
  check(winner.body.payment?.devMode === true, 'dev-mode payment info returned');
  const held = await call('GET', `/api/products/${slug}`);
  check(held.body.variants.find((v: any) => v.id === raceVariant.id).availableQuantity === 0, 'reserved pair is no longer available');

  console.log('\nidempotency');
  const replay = await call('POST', '/api/checkout', { token, headers: { 'idempotency-key': winKey }, body: { shippingAddress: address, items: [{ variantId: raceVariant.id, quantity: 1 }] } });
  check(replay.status === 200 && replay.body.replayed && replay.body.order.id === order.id, 'same key + payload replays the original order');
  const reused = await call('POST', '/api/checkout', { token, headers: { 'idempotency-key': winKey }, body: { shippingAddress: { ...address, city: 'Oakland' } } });
  check(reused.status === 422 && reused.body.code === 'IDEMPOTENCY_KEY_REUSED', 'same key + different payload -> 422');
  const noKey = await call('POST', '/api/checkout', { token, body: { shippingAddress: address } });
  check(noKey.status === 400 && noKey.body.code === 'IDEMPOTENCY_KEY_REQUIRED', 'missing Idempotency-Key -> 400');

  console.log('\npayment webhook (dev mode)');
  const evt = {
    id: `evt_${randomUUID()}`,
    type: 'payment_intent.succeeded',
    data: { object: { id: winner.body.payment.paymentIntentId, amount_received: order.totalCents, currency: order.currency, metadata: { orderId: order.id } } },
  };
  const hook = await call('POST', '/api/webhooks/stripe', { body: evt });
  check(hook.status === 200 && hook.body.outcome === 'paid', 'payment_intent.succeeded marks order paid', hook.body);
  const dup = await call('POST', '/api/webhooks/stripe', { body: evt });
  check(dup.status === 200 && dup.body.outcome === 'duplicate', 'redelivered event is deduplicated', dup.body);
  const paid = await call('GET', `/api/orders/${order.id}`, { token });
  check(paid.body.status === 'paid' && paid.body.paidAt, 'order status is paid');
  const mismatch = await call('POST', '/api/webhooks/stripe', { body: { ...evt, id: `evt_${randomUUID()}`, data: { object: { ...evt.data.object, amount_received: 1 } } } });
  check(mismatch.body.outcome === 'amount_mismatch', 'amount mismatch is not marked paid');

  console.log('\ncheckout from cart + cancel');
  const cartCheckout = await call('POST', '/api/checkout', { token, headers: { 'idempotency-key': randomUUID() }, body: { shippingAddress: address } });
  check(cartCheckout.status === 201 && cartCheckout.body.order.items.length === 1, 'checkout from cart', cartCheckout.body);
  const emptied = await call('GET', '/api/cart', { token });
  check(emptied.body.items.length === 0, 'cart emptied after checkout');
  const cancel = await call('POST', `/api/orders/${cartCheckout.body.order.id}/cancel`, { token });
  check(cancel.status === 200 && cancel.body.status === 'cancelled', 'customer cancels pending order (stock released)');
  const cancelPaid = await call('POST', `/api/orders/${order.id}/cancel`, { token });
  check(cancelPaid.status === 409 && cancelPaid.body.code === 'INVALID_STATUS_TRANSITION', 'customer cannot cancel a paid order');

  console.log('\norders + admin fulfilment');
  const mine = await call('GET', '/api/orders', { token });
  check(mine.status === 200 && mine.body.total === 2, "customer lists own orders", mine.body.total);
  const s1 = await call('PATCH', `/api/orders/${order.id}/status`, { token: adminToken, body: { status: 'authenticating' } });
  const s2 = await call('PATCH', `/api/orders/${order.id}/status`, { token: adminToken, body: { status: 'shipped' } });
  check(s1.body.status === 'authenticating' && s2.body.status === 'shipped', 'admin moves order paid -> authenticating -> shipped');
  const invalid = await call('PATCH', `/api/orders/${order.id}/status`, { token: adminToken, body: { status: 'authenticating' } });
  check(invalid.status === 409, 'invalid transition rejected');

  console.log('\nmerge endpoint + rate limiting');
  const mergeNoGuest = await call('POST', '/api/cart/merge', { token });
  check(mergeNoGuest.status === 200 && Array.isArray(mergeNoGuest.body.items), 'POST /cart/merge without a guest cart returns the account cart', mergeNoGuest.body);
  const mergeAnon = await call('POST', '/api/cart/merge');
  check(mergeAnon.status === 401, 'POST /cart/merge requires a Bearer token');
  const me = await call('GET', '/api/auth/me', { token });
  check(me.status === 200 && me.headers.get('x-ratelimit-limit') !== '5', 'auth/me uses the session bucket, not the login bucket', me.headers.get('x-ratelimit-limit'));
  // register + admin login used 2 of the 5/min credential allowance; keep failing logins until the limiter answers.
  let limited = await call('POST', '/api/auth/login', { body: { email, password: 'wrong-password1' } });
  for (let i = 0; i < 6 && limited.status !== 429; i++) {
    limited = await call('POST', '/api/auth/login', { body: { email, password: 'wrong-password1' } });
  }
  check(limited.status === 429 && limited.body.code === 'RATE_LIMITED' && limited.headers.get('retry-after'), 'login/register over 5/min -> 429', limited.body);
  const refreshAfterLimit = await call('POST', '/api/auth/refresh', { cookie: cookieValue(admin, 'refresh_token') });
  check(refreshAfterLimit.status === 200, 'refresh still works while the login bucket is exhausted', refreshAfterLimit.body);

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
