/**
 * API entry point. Components call `api.*` and never care where data comes from:
 *
 * - `VITE_API_URL` unset (or `VITE_USE_MOCKS=true`): the in-browser mock layer in ./mock.
 * - `VITE_API_URL` set: the /backend Fastify REST API under `${VITE_API_URL}/api`.
 *   If the server can't be reached at startup, the app falls back to mock data for the
 *   session and says so in a banner, instead of rendering a broken store.
 *
 * Auth follows the backend: a short-lived Bearer access token kept in memory, plus an
 * HTTP-only `refresh_token` cookie (path /api/auth) used to restore and rotate sessions.
 * Guest carts ride on the backend's signed `guest_session_id` cookie, so every request
 * is sent with `credentials: 'include'`.
 */
import { ApiError, isNetworkError, type CheckoutInput, type StoreApi } from './api-contract';
import { config } from './config';
import { mockApi } from './mock/server';
import type { AuthResult, Cart, CatalogFacets, CheckoutResult, Order, OrderList, ProductDetail, ProductList, ProductQuery, User } from './types';

export { ApiError, isNetworkError } from './api-contract';
export type { CheckoutInput, StoreApi } from './api-contract';

// ---------------------------------------------------------------------------
// HTTP client for the real backend
// ---------------------------------------------------------------------------

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

/**
 * The refresh cookie is HTTP-only, so JS can't tell whether one exists. This flag lets
 * first-time visitors skip a guaranteed-401 refresh call. That matters because every
 * /auth/* route shares one small per-IP rate-limit bucket on the backend.
 */
const SESSION_HINT = 'auth:hint';
const hint = {
  get: () => {
    try {
      return localStorage.getItem(SESSION_HINT) === '1';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) localStorage.setItem(SESSION_HINT, '1');
      else localStorage.removeItem(SESSION_HINT);
    } catch {
      /* storage unavailable */
    }
  },
};

/** Read the user from the access token's claims ({ sub, email, role }) instead of spending an extra /auth/me call. */
function userFromToken(token: string): User | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string; email?: string; role?: User['role']; iat?: number };
    if (!payload.sub || !payload.email) return null;
    return { id: payload.sub, email: payload.email, role: payload.role ?? 'customer', createdAt: payload.iat ? new Date(payload.iat * 1000).toISOString() : '' };
  } catch {
    return null;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | (string | number)[]>;
  headers?: Record<string, string>;
  /** Retry once after refreshing the access token on 401. Defaults to true. */
  retryAuth?: boolean;
  signal?: AbortSignal;
};

function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = new URL(`${config.apiUrl}/api${path}`);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return url.toString();
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'include',
    signal: opts.signal,
  });

  if (res.status === 401 && opts.retryAuth !== false && accessToken !== null) {
    if (await refreshAccessToken()) return request<T>(path, { ...opts, retryAuth: false });
  }
  if (res.status === 204) return undefined as T;

  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) throw ApiError.fromBody(res.status, data as never);
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** One refresh at a time, shared by every request that got a 401. */
function refreshAccessToken(): Promise<boolean> {
  refreshing ??= request<{ accessToken: string }>('/auth/refresh', { method: 'POST', retryAuth: false })
    .then((r) => {
      accessToken = r.accessToken;
      hint.set(true);
      return true;
    })
    .catch((e) => {
      accessToken = null;
      // Only forget the session when the server rejected it, not on a network blip or rate limit.
      if (e instanceof ApiError && e.status === 401) hint.set(false);
      return false;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

const httpApi: StoreApi = {
  listProducts: (q: ProductQuery) =>
    request<ProductList>('/products', {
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
    }),
  getFilters: () => request<CatalogFacets>('/products/filters'),
  getProduct: (idOrSlug) => request<ProductDetail>(`/products/${encodeURIComponent(idOrSlug)}`),

  getCart: () => request<Cart>('/cart'),
  addToCart: (variantId, quantity = 1) => request<Cart>('/cart/items', { method: 'POST', body: { variantId, quantity } }),
  updateCartItem: (itemId, quantity) => request<Cart>(`/cart/items/${itemId}`, { method: 'PATCH', body: { quantity } }),
  removeCartItem: (itemId) => request<Cart>(`/cart/items/${itemId}`, { method: 'DELETE' }),
  clearCart: () => request<void>('/cart', { method: 'DELETE' }),

  async register(email, password) {
    const r = await request<AuthResult>('/auth/register', { method: 'POST', body: { email, password }, retryAuth: false });
    accessToken = r.accessToken;
    hint.set(true);
    return r;
  },
  async login(email, password) {
    const r = await request<AuthResult>('/auth/login', { method: 'POST', body: { email, password }, retryAuth: false });
    accessToken = r.accessToken;
    hint.set(true);
    return r;
  },
  async logout() {
    try {
      await request<void>('/auth/logout', { method: 'POST', retryAuth: false });
    } finally {
      accessToken = null;
      hint.set(false);
    }
  },
  async restoreSession() {
    if (!accessToken) {
      if (!hint.get() || !(await refreshAccessToken())) return null;
    }
    const fromToken = accessToken ? userFromToken(accessToken) : null;
    if (fromToken) return fromToken;
    try {
      return await request<User>('/auth/me');
    } catch {
      return null;
    }
  },

  checkout: (input: CheckoutInput, idempotencyKey: string) =>
    request<CheckoutResult>('/checkout', { method: 'POST', body: input, headers: { 'Idempotency-Key': idempotencyKey } }),
  listOrders: (params = {}) => request<OrderList>('/orders', { query: params }),
  getOrder: (id) => request<Order>(`/orders/${id}`),
  cancelOrder: (id) => request<Order>(`/orders/${id}/cancel`, { method: 'POST' }),
};

// ---------------------------------------------------------------------------
// Mode selection
// ---------------------------------------------------------------------------

export type ApiMode = { kind: 'api' | 'mock'; reason: 'configured' | 'no-api-url' | 'forced' | 'unreachable'; apiUrl: string };

let modePromise: Promise<ApiMode> | null = null;

async function probe(): Promise<ApiMode> {
  if (config.forceMocks) return { kind: 'mock', reason: 'forced', apiUrl: config.apiUrl };
  if (!config.apiUrl) return { kind: 'mock', reason: 'no-api-url', apiUrl: '' };
  try {
    // /health answers 503 when a dependency is degraded; any HTTP answer means the server is there.
    await fetch(`${config.apiUrl}/health`, { signal: AbortSignal.timeout(3500) });
    return { kind: 'api', reason: 'configured', apiUrl: config.apiUrl };
  } catch (e) {
    if (isNetworkError(e)) {
      console.warn(`[api] ${config.apiUrl} is unreachable; using mock data for this session.`);
      return { kind: 'mock', reason: 'unreachable', apiUrl: config.apiUrl };
    }
    throw e;
  }
}

export function getApiMode(): Promise<ApiMode> {
  modePromise ??= probe();
  return modePromise;
}

async function impl(): Promise<StoreApi> {
  return (await getApiMode()).kind === 'api' ? httpApi : mockApi;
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
