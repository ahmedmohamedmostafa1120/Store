/** Runtime configuration read from Vite env vars. */
const rawUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';

export const config = {
  /** Backend origin, e.g. http://localhost:3000. Empty means mock data only. */
  apiUrl: rawUrl.replace(/\/+$/, '').replace(/\/api$/, ''),
  forceMocks: String(import.meta.env.VITE_USE_MOCKS ?? '').toLowerCase() === 'true',
  /** Matches the backend defaults (FREE_SHIPPING_THRESHOLD_CENTS / SHIPPING_FLAT_CENTS). */
  freeShippingThresholdCents: 20_000,
  flatShippingCents: 1_500,
  currency: 'USD',
  brandName: 'SOLE INDEX',
} as const;
