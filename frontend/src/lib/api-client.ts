/**
 * Typed HTTP client for the /backend REST API.
 *
 * - Base URL from `VITE_API_URL` (see ./config). In local dev that is `/api`, served by Vite's
 *   proxy to http://localhost:4000, so cookies are first-party; an absolute origin
 *   (http://localhost:4000) also works through CORS.
 * - Every request is sent with `credentials: 'include'` so the HTTP-only `refresh_token` and the
 *   signed `guest_session_id` cookies travel with it.
 * - Access tokens live in memory only. On a 401 the client refreshes silently once
 *   (POST /api/auth/refresh) and replays the request. Only one refresh runs at a time: requests
 *   that fail or start while it is running wait in a queue and replay with the new token. A Web
 *   Lock serialises refreshes across tabs too, because the backend rotates refresh tokens and
 *   treats reuse of an old one as theft (it would revoke the session).
 * - Each request carries a fresh `x-request-id`. The backend adopts it, logs it, and echoes it,
 *   so a failure in the browser console can be matched to the server log line.
 */
import type { AccessTokenClaims, ApiErrorBody, ErrorCode, RefreshResult, User } from '@/types/api';
import { config } from './config';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode | (string & {}),
    message: string,
    public details?: unknown,
    /** The backend's `x-request-id` for this call, to look up in the server logs. */
    public requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static fromBody(status: number, body: Partial<ApiErrorBody> | null, requestId?: string): ApiError {
    return new ApiError(status, body?.code ?? 'HTTP_ERROR', body?.message ?? `Request failed (${status})`, body?.details, body?.requestId ?? requestId);
  }

  is(code: ErrorCode): boolean {
    return this.code === code;
  }
}

/** True when the request never reached the server (offline, CORS, DNS, refused). */
export const isNetworkError = (e: unknown) => e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError');

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
/** Whether this page load has tried the refresh cookie yet. */
let restoreAttempted = false;

type SessionEvent = { type: 'token'; token: string } | { type: 'logout' };
type Listener = (e: SessionEvent | { type: 'expired' }) => void;
const listeners = new Set<Listener>();
const emit = (e: SessionEvent | { type: 'expired' }) => listeners.forEach((l) => l(e));

/** Shares new tokens and logouts with the store's other tabs. */
const channel: BroadcastChannel | null = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('sneakers-auth');
// Node (tests) keeps the process alive for an open channel; browsers have no unref.
(channel as { unref?: () => void } | null)?.unref?.();
channel?.addEventListener('message', (ev: MessageEvent<SessionEvent>) => {
  if (ev.data?.type === 'token') accessToken = ev.data.token;
  if (ev.data?.type === 'logout') accessToken = null;
  emit(ev.data);
});

/**
 * The refresh cookie is HTTP-only, so JS can't see whether one exists. This flag lets first-time
 * visitors skip a refresh call that is sure to fail.
 */
const SESSION_HINT = 'auth:hint';
const storage = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* storage unavailable */
    }
  },
};

function decodeClaims(token: string): AccessTokenClaims | null {
  try {
    const json = atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'));
    const c = JSON.parse(json) as Partial<AccessTokenClaims>;
    return c.sub && c.email ? (c as AccessTokenClaims) : null;
  } catch {
    return null;
  }
}

/** True when the token expires within `skewMs` (or can't be read). */
function expiresSoon(token: string, skewMs = 10_000): boolean {
  const exp = decodeClaims(token)?.exp;
  return exp ? exp * 1000 - Date.now() < skewMs : false;
}

export const session = {
  get accessToken() {
    return accessToken;
  },
  /** Call after login/register. */
  start(token: string) {
    accessToken = token;
    storage.set(SESSION_HINT, '1');
    channel?.postMessage({ type: 'token', token } satisfies SessionEvent);
  },
  /** Call after logout. */
  end() {
    accessToken = null;
    storage.set(SESSION_HINT, null);
    channel?.postMessage({ type: 'logout' } satisfies SessionEvent);
  },
  /** Whether this browser has signed in before and may hold a refresh cookie. */
  mayHaveRefreshCookie: () => storage.get(SESSION_HINT) === '1',
  /** The signed-in user, read from the access token's claims ({ sub, email, role }). */
  user(): User | null {
    const c = accessToken ? decodeClaims(accessToken) : null;
    return c ? { id: c.sub, email: c.email, role: c.role ?? 'customer', createdAt: c.iat ? new Date(c.iat * 1000).toISOString() : '' } : null;
  },
  /** 'token' and 'logout' (also from other tabs), and 'expired' when a silent refresh was refused. */
  subscribe(l: Listener) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

type Query = Record<string, string | number | boolean | undefined | null | (string | number)[]>;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  headers?: Record<string, string>;
  /**
   * 'auto' (default): send the bearer token if any; refresh and replay once on 401.
   * 'none': public or credential endpoints (catalog, login, register, refresh, logout). Never
   *   sends a bearer token and never waits for or triggers a refresh.
   */
  auth?: 'auto' | 'none';
  signal?: AbortSignal;
};

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${config.apiUrl}/api${path}`, typeof window === 'undefined' ? 'http://localhost' : window.location.origin);
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return config.apiUrl ? url.toString() : `${url.pathname}${url.search}`;
}

const newRequestId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function send(path: string, opts: RequestOptions, token: string | null): Promise<{ res: Response; requestId: string }> {
  const requestId = newRequestId();
  const headers: Record<string, string> = { Accept: 'application/json', 'x-request-id': requestId, ...opts.headers };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token && opts.auth !== 'none') headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: 'include',
      signal: opts.signal,
    });
    return { res, requestId: res.headers.get('x-request-id') ?? requestId };
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) {
      console.warn(`[api] ${opts.method ?? 'GET'} /api${path} failed before reaching the server (x-request-id ${requestId})`, e);
    }
    throw e;
  }
}

async function parse<T>(path: string, opts: RequestOptions, res: Response, requestId: string): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = ApiError.fromBody(res.status, data as Partial<ApiErrorBody> | null, requestId);
    const log = res.status >= 500 ? console.error : console.warn;
    log(`[api] ${opts.method ?? 'GET'} /api${path} -> ${res.status} ${err.code}: ${err.message} (x-request-id ${err.requestId})`, err.details ?? '');
    throw err;
  }
  return data as T;
}

/**
 * Exchange the refresh cookie for a new access token. Single-flight per tab (every caller shares
 * one promise) and serialised across tabs with a Web Lock.
 */
export function refreshSession(): Promise<boolean> {
  restoreAttempted = true;
  if (refreshing) return refreshing;
  const stale = accessToken;
  const run = async (): Promise<boolean> => {
    // Another tab may have refreshed while we waited for the lock and broadcast its token.
    if (accessToken && accessToken !== stale && !expiresSoon(accessToken)) return true;
    try {
      const { res, requestId } = await send('/auth/refresh', { method: 'POST', auth: 'none' }, null);
      const r = await parse<RefreshResult>('/auth/refresh', { method: 'POST' }, res, requestId);
      session.start(r.accessToken);
      emit({ type: 'token', token: r.accessToken });
      return true;
    } catch (e) {
      // Forget the session only when the server refused it, not on a network blip or 429.
      if (e instanceof ApiError && e.status === 401) {
        accessToken = null;
        storage.set(SESSION_HINT, null);
        emit({ type: 'expired' });
      }
      return false;
    }
  };
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  refreshing = (locks ? locks.request('sneakers-auth-refresh', run) : run()).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/** Send a request to `/api{path}` and return the parsed JSON body (typed by the caller). */
export async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const usesAuth = opts.auth !== 'none';
  if (usesAuth) {
    // Queue behind a refresh that is already running; on the first call of a page load, restore the
    // session first (so a signed-in shopper's cart is never fetched as a guest's); and refresh ahead
    // of a token about to expire.
    if (refreshing) await refreshing;
    else if (!accessToken && !restoreAttempted && session.mayHaveRefreshCookie()) await refreshSession();
    else if (accessToken && expiresSoon(accessToken)) await refreshSession();
  }

  const sentToken = usesAuth ? accessToken : null;
  const first = await send(path, opts, sentToken);

  if (first.res.status === 401 && usesAuth && (sentToken !== null || session.mayHaveRefreshCookie())) {
    // If another request already refreshed while this one was in flight, just replay.
    const ok = accessToken && accessToken !== sentToken ? true : await refreshSession();
    if (ok && accessToken) {
      const retry = await send(path, opts, accessToken);
      return parse<T>(path, opts, retry.res, retry.requestId);
    }
  }
  return parse<T>(path, opts, first.res, first.requestId);
}

export const apiClient = {
  get: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) => apiRequest<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method' | 'body'>) => apiRequest<T>(path, { ...opts, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, 'method' | 'body'>) => apiRequest<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T>(path: string, opts?: Omit<RequestOptions, 'method' | 'body'>) => apiRequest<T>(path, { ...opts, method: 'DELETE' }),
};

/** GET /health (outside /api). Any HTTP answer means the server is up; 503 means a dependency is down. */
export async function pingHealth(timeoutMs = 3500): Promise<Response> {
  const url = config.apiUrl ? `${config.apiUrl}/health` : '/health';
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'x-request-id': newRequestId() } });
}
