/**
 * API entry point. Components call `api.*` and never care where data comes from:
 *
 * - Default (local dev): the live /backend REST API through ./api-client. `VITE_API_URL=/api`
 *   goes through Vite's proxy to http://localhost:4000; an absolute origin goes direct via CORS.
 * - `VITE_USE_MOCKS=true`, or no `VITE_API_URL` at all: the in-browser demo layer in ./mock.
 *
 * There is no silent fallback to demo data: if the API can't be reached, live screens show
 * their error states and a banner says the backend is down, so a broken integration is visible.
 */
import type { Cart, CatalogFacets, CheckoutBody, CheckoutResult, Order, OrderList, ProductDetail, ProductList, ProductQuery, User, AuthResult } from '@/types/api';
import { ApiError, apiClient, isNetworkError, pingHealth, refreshSession, session } from './api-client';
import type { CheckoutInput, StoreApi } from './api-contract';
import { config } from './config';
import { mockApi } from './mock/server';

export { ApiError, isNetworkError, session } from './api-client';
export type { CheckoutInput, StoreApi } from './api-contract';

/**
 * Set while a guest has put something in a server-side cart. The cart itself is keyed by the
 * backend's signed, HTTP-only `guest_session_id` cookie (30 days), which JS can't read; this flag
 * tells the app a merge is worth calling when a session is restored rather than started.
 */
const GUEST_CART = 'cart:guest';
const guestCart = {
  mark: () => {
    if (session.accessToken) return;
    try {
      localStorage.setItem(GUEST_CART, '1');
    } catch {
      /* storage unavailable */
    }
  },
  pending: () => {
    try {
      return localStorage.getItem(GUEST_CART) === '1';
    } catch {
      return false;
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(GUEST_CART);
    } catch {
      /* storage unavailable */
    }
  },
};

const { get, post, patch } = apiClient;

const httpApi: StoreApi = {
  listProducts: (q: ProductQuery) =>
    get<ProductList>('/products', {
      query: {
        page: q.page,
        pageSize: q.pageSize,
        q: q.q?.trim() || undefined,
        brands: q.brands,
        sizes: q.sizes,
        minPrice: q.minPrice,
        maxPrice: q.maxPrice,
        inStock: q.inStock === undefined ? undefined : String(q.inStock),
        sort: q.sort,
      },
      auth: 'none',
    }),
  // The catalog is public: these never wait for a session refresh.
  getFilters: () => get<CatalogFacets>('/products/filters', { auth: 'none' }),
  getProduct: (idOrSlug) => get<ProductDetail>(`/products/${encodeURIComponent(idOrSlug)}`, { auth: 'none' }),

  getCart: () => get<Cart>('/cart'),
  async addToCart(variantId, quantity = 1) {
    const cart = await post<Cart>('/cart/items', { variantId, quantity });
    guestCart.mark();
    return cart;
  },
  updateCartItem: (itemId, quantity) => patch<Cart>(`/cart/items/${itemId}`, { quantity }),
  removeCartItem: (itemId) => apiClient.delete<Cart>(`/cart/items/${itemId}`),
  clearCart: () => apiClient.delete<void>('/cart'),
  async mergeCart() {
    const cart = await post<Cart>('/cart/merge');
    guestCart.clear();
    return cart;
  },

  async register(email, password) {
    const r = await post<AuthResult>('/auth/register', { email, password }, { auth: 'none' });
    session.start(r.accessToken);
    return r;
  },
  async login(email, password) {
    const r = await post<AuthResult>('/auth/login', { email, password }, { auth: 'none' });
    session.start(r.accessToken);
    return r;
  },
  async logout() {
    try {
      await post<void>('/auth/logout', undefined, { auth: 'none' });
    } finally {
      session.end();
    }
  },
  async restoreSession(): Promise<User | null> {
    if (!session.accessToken) {
      if (!session.mayHaveRefreshCookie() || !(await refreshSession())) return null;
    }
    // A guest cart built while signed out (e.g. after the access token was lost) joins the account.
    if (guestCart.pending()) await httpApi.mergeCart().catch(() => undefined);
    const fromToken = session.user();
    if (fromToken) return fromToken;
    try {
      return await get<User>('/auth/me');
    } catch {
      return null;
    }
  },

  checkout: (input: CheckoutInput, idempotencyKey: string) =>
    post<CheckoutResult>('/checkout', input satisfies CheckoutBody, { headers: { 'Idempotency-Key': idempotencyKey } }),
  listOrders: (params = {}) => get<OrderList>('/orders', { query: params }),
  getOrder: (id) => get<Order>(`/orders/${id}`),
  cancelOrder: (id) => post<Order>(`/orders/${id}/cancel`),
};

// ---------------------------------------------------------------------------
// Mode selection
// ---------------------------------------------------------------------------

export type ApiMode = {
  kind: 'api' | 'mock';
  reason: 'configured' | 'no-api-url' | 'forced';
  /** Backend origin, or '' for same-origin through the dev proxy. */
  apiUrl: string;
  /** API mode only: whether GET /health answered at startup. */
  reachable: boolean;
};

let modePromise: Promise<ApiMode> | null = null;

async function probe(): Promise<ApiMode> {
  if (config.useMocks) return { kind: 'mock', reason: config.apiConfigured ? 'forced' : 'no-api-url', apiUrl: config.apiUrl, reachable: false };
  try {
    const res = await pingHealth();
    // Through the Vite proxy a stopped backend shows up as a 5xx without our JSON body.
    const reachable = res.ok || (res.status === 503 && (res.headers.get('content-type') ?? '').includes('json'));
    if (!reachable) console.warn(`[api] ${config.apiUrl || 'the dev proxy'} answered /health with ${res.status}; is the backend running on :4000?`);
    return { kind: 'api', reason: 'configured', apiUrl: config.apiUrl, reachable };
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    console.warn(`[api] ${config.apiUrl || 'the dev proxy'} is unreachable; is the backend running on :4000?`);
    return { kind: 'api', reason: 'configured', apiUrl: config.apiUrl, reachable: false };
  }
}

export function getApiMode(): Promise<ApiMode> {
  modePromise ??= probe();
  return modePromise;
}

async function impl(): Promise<StoreApi> {
  return config.useMocks ? mockApi : httpApi;
}

/** The app's API. Each call resolves the data source once, then delegates. */
export const api: StoreApi = new Proxy({} as StoreApi, {
  get(_t, prop: keyof StoreApi) {
    return async (...args: unknown[]) => {
      const target = await impl();
      return (target[prop] as (...a: unknown[]) => unknown)(...args);
    };
  },
});

/** Human-readable message for any thrown value. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (isNetworkError(e)) return 'Network error. Check your connection and try again.';
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
