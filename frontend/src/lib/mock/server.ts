/**
 * In-browser implementation of the backend contract, backed by the mock catalog and
 * localStorage. It mirrors the backend's rules (filters, sorting, cart limits, shipping,
 * checkout reservations, order statuses) closely enough to develop the UI without a server.
 */
import { config } from '../config';
import { readStore, writeStore } from '../storage';
import type {
  AuthResult,
  Cart,
  CartLine,
  CatalogFacets,
  CheckoutResult,
  Order,
  OrderList,
  OrderStatus,
  ProductDetail,
  ProductList,
  ProductQuery,
  ProductSummary,
  ShippingAddress,
  User,
} from '../types';
import { ApiError, type CheckoutInput, type StoreApi } from '../api-contract';
import { mockProducts } from './catalog';

const KEYS = { cart: 'mock:cart', orders: 'mock:orders', user: 'mock:user', users: 'mock:users' };
const delay = (ms = 220 + Math.random() * 260) => new Promise((r) => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();

export function toSummary(p: ProductDetail): ProductSummary {
  const available = p.variants.filter((v) => v.inStock);
  return {
    id: p.id,
    slug: p.slug,
    sku: p.sku,
    title: p.title,
    brand: p.brand,
    silhouette: p.silhouette,
    colorway: p.colorway,
    releaseDate: p.releaseDate,
    basePriceCents: p.basePriceCents,
    fromPriceCents: available.length ? Math.min(...available.map((v) => v.priceCents)) : p.basePriceCents,
    image: p.images[0] ?? null,
    availableSizes: available.map((v) => v.sizeUs),
    inStock: available.length > 0,
    condition: p.condition,
  };
}

function haystack(p: ProductDetail) {
  return `${p.title} ${p.brand} ${p.silhouette} ${p.colorway} ${p.sku}`.toLowerCase();
}

function listProducts(query: ProductQuery): ProductList {
  const page = query.page ?? 1;
  const pageSize = Math.min(query.pageSize ?? 24, 100);
  const tokens = query.q?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const brands = query.brands?.map((b) => b.toLowerCase());
  let rows = mockProducts.filter((p) => {
    const hay = haystack(p);
    if (tokens.length && !tokens.every((t) => hay.includes(t))) return false;
    if (brands?.length && !brands.includes(p.brand.toLowerCase())) return false;
    if (query.sizes?.length && !p.variants.some((v) => v.inStock && query.sizes!.includes(v.sizeUs))) return false;
    if (query.inStock && !p.variants.some((v) => v.inStock)) return false;
    if (query.minPrice !== undefined && p.basePriceCents < query.minPrice) return false;
    if (query.maxPrice !== undefined && p.basePriceCents > query.maxPrice) return false;
    return true;
  });

  const sort = query.sort ?? (query.q ? 'relevance' : 'newest');
  const score = (p: ProductDetail) => tokens.reduce((s, t) => s + (p.title.toLowerCase().includes(t) ? 2 : 1), 0);
  const cmp: Record<string, (a: ProductDetail, b: ProductDetail) => number> = {
    relevance: (a, b) => score(b) - score(a) || b.releaseDate.localeCompare(a.releaseDate),
    price_asc: (a, b) => a.basePriceCents - b.basePriceCents || a.title.localeCompare(b.title),
    price_desc: (a, b) => b.basePriceCents - a.basePriceCents || a.title.localeCompare(b.title),
    title: (a, b) => a.title.localeCompare(b.title),
    release_date: (a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.title.localeCompare(b.title),
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  };
  rows = [...rows].sort(cmp[sort] ?? cmp.newest);

  const total = rows.length;
  const items = rows.slice((page - 1) * pageSize, page * pageSize).map(toSummary);
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

function facets(): CatalogFacets {
  const counts = new Map<string, number>();
  const sizes = new Set<number>();
  for (const p of mockProducts) {
    counts.set(p.brand, (counts.get(p.brand) ?? 0) + 1);
    p.variants.filter((v) => v.inStock).forEach((v) => sizes.add(v.sizeUs));
  }
  const prices = mockProducts.map((p) => p.basePriceCents);
  return {
    brands: [...counts].map(([brand, count]) => ({ brand, count })).sort((a, b) => a.brand.localeCompare(b.brand)),
    sizes: [...sizes].sort((a, b) => a - b),
    priceRange: { minCents: Math.min(...prices), maxCents: Math.max(...prices) },
  };
}

function findProduct(idOrSlug: string): ProductDetail {
  const p = mockProducts.find((x) => x.slug === idOrSlug || x.id === idOrSlug);
  if (!p) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  return p;
}

function findVariant(variantId: string) {
  for (const p of mockProducts) {
    const v = p.variants.find((x) => x.id === variantId);
    if (v) return { p, v };
  }
  throw new ApiError(404, 'NOT_FOUND', 'Size not found');
}

// ---------- cart ----------
type StoredLine = { id: string; variantId: string; quantity: number };

function cartView(lines: StoredLine[]): Cart {
  const items: CartLine[] = lines.flatMap((l) => {
    try {
      const { p, v } = findVariant(l.variantId);
      return [
        {
          id: l.id,
          variantId: v.id,
          productId: p.id,
          slug: p.slug,
          title: p.title,
          brand: p.brand,
          colorway: p.colorway,
          image: p.images[0]?.url ?? null,
          sizeUs: v.sizeUs,
          sizeEu: v.sizeEu,
          quantity: l.quantity,
          unitPriceCents: v.priceCents,
          lineTotalCents: v.priceCents * l.quantity,
          availableQuantity: v.availableQuantity,
          isAvailable: v.availableQuantity >= l.quantity,
        },
      ];
    } catch {
      return [];
    }
  });
  const subtotalCents = items.reduce((s, i) => s + i.lineTotalCents, 0);
  const shippingCents = shippingFor(subtotalCents);
  return {
    id: lines.length ? 'mock-cart' : null,
    items,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    currency: config.currency,
  };
}

export function shippingFor(subtotalCents: number) {
  if (subtotalCents === 0) return 0;
  return subtotalCents >= config.freeShippingThresholdCents ? 0 : config.flatShippingCents;
}

const readCart = () => readStore<StoredLine[]>(KEYS.cart, []);
const writeCart = (lines: StoredLine[]) => writeStore(KEYS.cart, lines);

function checkQuantity(variantId: string, quantity: number) {
  const { v } = findVariant(variantId);
  if (quantity > 10) throw new ApiError(400, 'VALIDATION_ERROR', 'You can add at most 10 of one size');
  if (quantity > v.availableQuantity) {
    throw new ApiError(409, 'INSUFFICIENT_STOCK', v.availableQuantity ? `Only ${v.availableQuantity} left in this size` : 'This size is sold out');
  }
}

// ---------- auth ----------
type StoredUser = User & { password: string };

function currentUser(): User | null {
  return readStore<User | null>(KEYS.user, null);
}

function requireUser(): User {
  const u = currentUser();
  if (!u) throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in');
  return u;
}

function session(user: User): AuthResult {
  writeStore(KEYS.user, user);
  return { user, accessToken: 'mock-token', tokenType: 'Bearer', expiresIn: '15m' };
}

// ---------- orders ----------
/** Mock orders advance through the fulfilment flow on a timer so the timeline has something to show. */
type StoredOrder = Order & { timeline?: { status: OrderStatus; atMs: number }[] };

function materialize(o: StoredOrder): Order {
  if (!o.timeline || o.status === 'cancelled') return o;
  const now = Date.now();
  const reached = o.timeline.filter((t) => t.atMs <= now);
  const last = reached[reached.length - 1];
  const paid = o.timeline.find((t) => t.status === 'paid');
  return {
    ...o,
    status: last?.status ?? o.status,
    paidAt: paid && paid.atMs <= now ? new Date(paid.atMs).toISOString() : null,
    reservationExpiresAt: paid && paid.atMs <= now ? null : o.reservationExpiresAt,
  };
}

const readOrders = () => readStore<StoredOrder[]>(KEYS.orders, []);

function seedHistory(user: User) {
  const orders = readOrders();
  if (orders.some((o) => o.userId === user.id)) return;
  const pick = (slug: number, size: number) => {
    const p = mockProducts[slug]!;
    const v = p.variants.find((x) => x.sizeUs === size) ?? p.variants[0]!;
    return { id: uuid(), productId: p.id, variantId: v.id, productTitle: p.title, sku: p.sku, sizeUs: v.sizeUs, quantity: 1, unitPriceCents: v.priceCents, lineTotalCents: v.priceCents };
  };
  const address: ShippingAddress = { fullName: 'Sample Customer', line1: '120 Mercer St', city: 'New York', state: 'NY', postalCode: '10012', country: 'US' };
  const make = (daysAgo: number, items: ReturnType<typeof pick>[], steps: OrderStatus[]): StoredOrder => {
    const created = Date.now() - daysAgo * 86_400_000;
    const subtotal = items.reduce((s, i) => s + i.lineTotalCents, 0);
    const shipping = shippingFor(subtotal);
    return {
      id: uuid(),
      userId: user.id,
      status: 'pending',
      subtotalCents: subtotal,
      shippingCents: shipping,
      totalCents: subtotal + shipping,
      currency: config.currency,
      shippingAddress: address,
      items,
      paymentIntentId: `pi_mock_${uuid().slice(0, 8)}`,
      reservationExpiresAt: new Date(created + 600_000).toISOString(),
      paidAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: new Date(created).toISOString(),
      timeline: steps.map((status, i) => ({ status, atMs: created + i * 86_400_000 * 1.5 })),
    };
  };
  writeStore(KEYS.orders, [
    ...orders,
    make(3, [pick(0, 10)], ['pending', 'paid', 'authenticating']),
    make(21, [pick(1, 9.5), pick(5, 10)], ['pending', 'paid', 'authenticating', 'shipped', 'delivered']),
  ]);
}

// ---------- the API ----------
export const mockApi: StoreApi = {
  async listProducts(query) {
    await delay();
    return listProducts(query);
  },
  async getFilters() {
    await delay(120);
    return facets();
  },
  async getProduct(idOrSlug) {
    await delay();
    return findProduct(idOrSlug);
  },

  async getCart() {
    await delay(120);
    return cartView(readCart());
  },
  async addToCart(variantId, quantity = 1) {
    await delay();
    const lines = readCart();
    const existing = lines.find((l) => l.variantId === variantId);
    const next = (existing?.quantity ?? 0) + quantity;
    checkQuantity(variantId, next);
    writeCart(existing ? lines.map((l) => (l === existing ? { ...l, quantity: next } : l)) : [...lines, { id: uuid(), variantId, quantity }]);
    return cartView(readCart());
  },
  async updateCartItem(itemId, quantity) {
    await delay();
    const lines = readCart();
    const line = lines.find((l) => l.id === itemId);
    if (!line) throw new ApiError(404, 'NOT_FOUND', 'Cart item not found');
    checkQuantity(line.variantId, quantity);
    writeCart(lines.map((l) => (l.id === itemId ? { ...l, quantity } : l)));
    return cartView(readCart());
  },
  async removeCartItem(itemId) {
    await delay();
    writeCart(readCart().filter((l) => l.id !== itemId));
    return cartView(readCart());
  },
  async clearCart() {
    await delay(100);
    writeCart([]);
  },
  async mergeCart() {
    // One browser-local cart in demo mode: nothing to merge.
    return cartView(readCart());
  },

  async register(email, password) {
    await delay();
    const users = readStore<StoredUser[]>(KEYS.users, []);
    const normalized = email.trim().toLowerCase();
    if (users.some((u) => u.email === normalized)) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    const user: StoredUser = { id: uuid(), email: normalized, role: 'customer', createdAt: new Date().toISOString(), password };
    writeStore(KEYS.users, [...users, user]);
    const { password: _pw, ...publicUser } = user;
    seedHistory(publicUser);
    return session(publicUser);
  },
  async login(email, password) {
    await delay();
    const users = readStore<StoredUser[]>(KEYS.users, []);
    const normalized = email.trim().toLowerCase();
    let user = users.find((u) => u.email === normalized);
    if (user && user.password !== password) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    if (!user) {
      // Demo convenience: any new email signs straight in.
      user = { id: uuid(), email: normalized, role: 'customer', createdAt: new Date().toISOString(), password };
      writeStore(KEYS.users, [...users, user]);
    }
    const { password: _pw, ...publicUser } = user;
    seedHistory(publicUser);
    return session(publicUser);
  },
  async logout() {
    await delay(80);
    writeStore(KEYS.user, null);
  },
  async restoreSession() {
    return currentUser();
  },

  async checkout(input: CheckoutInput, idempotencyKey) {
    await delay(700);
    const user = requireUser();
    const orders = readOrders();
    const replay = orders.find((o) => o.userId === user.id && (o as StoredOrder & { key?: string }).key === idempotencyKey);
    if (replay) return { order: materialize(replay), payment: null, replayed: true };

    const lines = input.items ?? readCart().map((l) => ({ variantId: l.variantId, quantity: l.quantity }));
    if (!lines.length) throw new ApiError(400, 'CART_EMPTY', 'Your cart is empty');
    // Same 409 shape as the backend: every short line in details.items.
    const problems = lines.flatMap((l) => {
      const { v } = findVariant(l.variantId);
      return v.availableQuantity < l.quantity ? [{ variantId: v.id, requested: l.quantity, available: v.availableQuantity, reason: 'insufficient_stock' as const }] : [];
    });
    if (problems.length) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Some items are no longer available in the requested quantity', { items: problems });
    const items = lines.map((l) => {
      const { p, v } = findVariant(l.variantId);
      return { id: uuid(), productId: p.id, variantId: v.id, productTitle: p.title, sku: p.sku, sizeUs: v.sizeUs, quantity: l.quantity, unitPriceCents: v.priceCents, lineTotalCents: v.priceCents * l.quantity };
    });
    const subtotal = items.reduce((s, i) => s + i.lineTotalCents, 0);
    const shipping = shippingFor(subtotal);
    const now = Date.now();
    const id = uuid();
    const order: StoredOrder & { key: string } = {
      id,
      key: idempotencyKey,
      userId: user.id,
      status: 'pending',
      subtotalCents: subtotal,
      shippingCents: shipping,
      totalCents: subtotal + shipping,
      currency: config.currency,
      shippingAddress: input.shippingAddress,
      items,
      paymentIntentId: `pi_mock_${id.replace(/-/g, '').slice(0, 16)}`,
      reservationExpiresAt: new Date(now + 600_000).toISOString(),
      paidAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: new Date(now).toISOString(),
      // Demo pacing: paid after 4s, authenticating after 20s, shipped after 2 min, delivered after 10 min.
      timeline: [
        { status: 'pending', atMs: now },
        { status: 'paid', atMs: now + 4_000 },
        { status: 'authenticating', atMs: now + 20_000 },
        { status: 'shipped', atMs: now + 120_000 },
        { status: 'delivered', atMs: now + 600_000 },
      ],
    };
    writeStore(KEYS.orders, [...orders, order]);
    if (!input.items) writeCart([]);
    return { order: materialize(order), payment: { provider: 'dev', paymentIntentId: order.paymentIntentId!, clientSecret: null, devMode: true }, replayed: false } satisfies CheckoutResult;
  },

  async listOrders(params = {}) {
    await delay();
    const user = requireUser();
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 20;
    const mine = readOrders()
      .filter((o) => o.userId === user.id)
      .map(materialize)
      .filter((o) => !params.status || o.status === params.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      items: mine.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total: mine.length,
      totalPages: Math.max(1, Math.ceil(mine.length / pageSize)),
    } satisfies OrderList;
  },
  async getOrder(id) {
    await delay();
    const user = requireUser();
    const o = readOrders().find((x) => x.id === id && x.userId === user.id);
    if (!o) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    return materialize(o);
  },
  async cancelOrder(id) {
    await delay();
    const user = requireUser();
    const orders = readOrders();
    const o = orders.find((x) => x.id === id && x.userId === user.id);
    if (!o) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    if (materialize(o).status !== 'pending') throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'Only pending orders can be cancelled');
    const cancelled: StoredOrder = { ...o, status: 'cancelled', timeline: undefined, cancelledAt: new Date().toISOString(), cancelReason: 'Cancelled by customer' };
    writeStore(KEYS.orders, orders.map((x) => (x.id === id ? cancelled : x)));
    return cancelled;
  },
};
