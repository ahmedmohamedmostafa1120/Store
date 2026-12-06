import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiClient, session } from './api-client';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const token = (sub: string, expInSec = 900) => `${b64({ alg: 'HS256' })}.${b64({ sub, email: `${sub}@x.test`, role: 'customer', exp: Math.floor(Date.now() / 1000) + expInSec })}.sig`;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const failure = (p: Promise<unknown>): Promise<ApiError> =>
  p.then(
    () => {
      throw new Error('expected the request to fail');
    },
    (e: unknown) => e as ApiError,
  );

describe('api-client', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    session.end();
  });

  it('refreshes once for concurrent 401s and replays every queued request with the new token', async () => {
    const stale = token('u1');
    const fresh = token('u1', 1800);
    session.start(stale);
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).Authorization;
      if (url === '/api/auth/refresh') {
        refreshCalls++;
        expect(auth).toBeUndefined();
        expect(init.credentials).toBe('include');
        await new Promise((r) => setTimeout(r, 20));
        return json(200, { accessToken: fresh, tokenType: 'Bearer', expiresIn: '15m' });
      }
      return auth === `Bearer ${fresh}` ? json(200, { url }) : json(401, { code: 'TOKEN_EXPIRED', message: 'Access token expired' });
    });

    const results = await Promise.all([apiClient.get<{ url: string }>('/orders'), apiClient.get<{ url: string }>('/cart'), apiClient.post<{ url: string }>('/cart/merge')]);
    expect(results.map((r) => r.url)).toEqual(['/api/orders', '/api/cart', '/api/cart/merge']);
    expect(refreshCalls).toBe(1);
    expect(session.accessToken).toBe(fresh);
  });

  it('sends an x-request-id and puts the server one on ApiError', async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      const id = (init.headers as Record<string, string>)['x-request-id'];
      expect(id).toMatch(/[0-9a-f-]{16,}/);
      return json(409, { code: 'INSUFFICIENT_STOCK', message: 'Some items are no longer available', details: { items: [] } }, { 'x-request-id': id! });
    });
    const err = await failure(apiClient.post('/checkout', {}, { headers: { 'Idempotency-Key': 'k-12345678' } }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('INSUFFICIENT_STOCK');
    expect(err.requestId).toBe((fetchMock.mock.calls[0]![1].headers as Record<string, string>)['x-request-id']);
    expect((fetchMock.mock.calls[0]![1].headers as Record<string, string>)['Idempotency-Key']).toBe('k-12345678');
  });

  it('ends the session when the refresh is refused', async () => {
    session.start(token('u2'));
    const events: string[] = [];
    const off = session.subscribe((e) => events.push(e.type));
    fetchMock.mockImplementation(async (url: string) =>
      url === '/api/auth/refresh' ? json(401, { code: 'UNAUTHORIZED', message: 'Refresh token has been revoked' }) : json(401, { code: 'TOKEN_EXPIRED', message: 'expired' }),
    );
    const err = await failure(apiClient.get('/orders'));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(session.accessToken).toBeNull();
    expect(events).toContain('expired');
    off();
  });

  it('does not try to refresh after a failed login', async () => {
    fetchMock.mockResolvedValue(json(401, { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' }));
    const err = await failure(apiClient.post('/auth/login', { email: 'a@b.c', password: 'x' }, { auth: 'none' }));
    expect(err.code).toBe('INVALID_CREDENTIALS');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
