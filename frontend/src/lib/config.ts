/** Runtime configuration read from Vite env vars. */
const raw = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';

export const config = {
  /**
   * Backend origin without `/api`. Empty string means same origin: in local dev Vite proxies
   * `/api` and `/health` to the backend (VITE_API_URL=/api, the default in .env.development).
   * An absolute value such as http://localhost:4000 calls the backend directly through CORS.
   */
  apiUrl: raw.replace(/\/+$/, '').replace(/\/api$/, ''),
  /** True when VITE_API_URL is set at all ('/api' counts). */
  apiConfigured: raw !== '',
  /** In-browser demo data. Only when asked for, or when no API is configured (e.g. a static preview build). */
  useMocks: String(import.meta.env.VITE_USE_MOCKS ?? '').toLowerCase() === 'true' || raw === '',
  /** Matches the backend defaults (FREE_SHIPPING_THRESHOLD_CENTS / SHIPPING_FLAT_CENTS). */
  freeShippingThresholdCents: 20_000,
  flatShippingCents: 1_500,
  currency: 'USD',
  brandName: 'SOLE INDEX',
} as const;
