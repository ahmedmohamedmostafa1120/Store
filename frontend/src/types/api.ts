/**
 * Shared type contract with /backend.
 *
 * Every type here mirrors a Zod response schema in /backend/src/modules/*\/*.schemas.ts, and the
 * component names in the OpenAPI document served at /docs/json (ProductSummary, ProductDetail,
 * Cart, Order, CheckoutResponse, User, AuthResponse, Error…). Field names are exactly what the
 * API sends: the API speaks camelCase, while MySQL columns are snake_case. The mapping matters
 * in two places:
 *
 * - Money: every `*_cents` column (`base_price_cents`, `price_override_cents`, `unit_price_cents`,
 *   `subtotal_cents`…) is sent as an integer `…Cents` field. Never do float math on prices: use
 *   the helpers at the bottom of this file.
 * - Images: `products.images_json` (a JSON array column) is sent as `images: ProductImage[]` on
 *   product detail, and its first entry as `image` on summaries. `normalizeImages` accepts either
 *   form (a parsed array or the raw JSON string) for data that skips the API's serializer.
 *
 * Keep this file in step with the backend schemas when either side changes.
 */

// ---------------------------------------------------------------------------
// Errors: always `{ code, message, details?, requestId? }`
// ---------------------------------------------------------------------------

/** /backend/src/shared/errors.ts `ErrorCode`. */
export const errorCodes = [
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'INVALID_CREDENTIALS',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'EMAIL_TAKEN',
  'CART_EMPTY',
  'INSUFFICIENT_STOCK',
  'PRODUCT_UNAVAILABLE',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_IN_PROGRESS',
  'IDEMPOTENCY_KEY_REUSED',
  'INVALID_STATUS_TRANSITION',
  'WEBHOOK_SIGNATURE_INVALID',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof errorCodes)[number];

/** The `Error` component: the body of every non-2xx response. */
export type ApiErrorBody = { code: ErrorCode | (string & {}); message: string; details?: unknown; requestId?: string };

/** `details` of a 400 VALIDATION_ERROR. */
export type ValidationIssue = { path: string; message: string; location?: string };

/** One problem line in a checkout 409 INSUFFICIENT_STOCK (`details.items`). */
export type StockProblem = {
  variantId: string;
  requested: number;
  available: number;
  reason: 'insufficient_stock' | 'unavailable' | 'not_found';
};
/** `details` of 409 INSUFFICIENT_STOCK from POST /api/checkout. */
export type CheckoutStockConflictDetails = { items: StockProblem[] };
/** `details` of 409 INSUFFICIENT_STOCK from POST/PATCH /api/cart/items. */
export type CartStockConflictDetails = { requested: number; available: number };

/** `details` of 429 RATE_LIMITED. */
export type RateLimitDetails = { tier: string; limit: number; windowSeconds: number; retryAfterSeconds: number };

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

/** One entry of `products.images_json`. */
export type ProductImage = { url: string; alt: string };

export type ProductSummary = {
  id: string;
  slug: string;
  sku: string;
  title: string;
  brand: string;
  silhouette: string;
  colorway: string;
  /** ISO date (YYYY-MM-DD). */
  releaseDate: string;
  /** Retail price (`products.base_price_cents`). */
  basePriceCents: number;
  /** Lowest price among in-stock sizes (or base price if sold out). */
  fromPriceCents: number;
  /** First entry of `images_json`, or null. */
  image: ProductImage | null;
  availableSizes: number[];
  inStock: boolean;
};

export type Paginated<T> = { items: T[]; page: number; pageSize: number; total: number; totalPages: number };
export type ProductList = Paginated<ProductSummary>;

export type ProductVariant = {
  id: string;
  sizeUs: number;
  sizeEu: number;
  /** `price_override_cents ?? base_price_cents`. */
  priceCents: number;
  /** `stock_quantity - reserved_quantity`, never negative. */
  availableQuantity: number;
  inStock: boolean;
};

export type ProductDetail = {
  id: string;
  slug: string;
  sku: string;
  title: string;
  brand: string;
  silhouette: string;
  description: string;
  colorway: string;
  releaseDate: string;
  basePriceCents: number;
  /** `products.images_json`. */
  images: ProductImage[];
  isActive: boolean;
  variants: ProductVariant[];
  createdAt: string;
};

/** The `CatalogFilters` component (GET /api/products/filters). */
export type CatalogFacets = {
  brands: { brand: string; count: number }[];
  sizes: number[];
  priceRange: { minCents: number; maxCents: number };
};

export const productSorts = ['relevance', 'newest', 'release_date', 'price_asc', 'price_desc', 'title'] as const;
export type ProductSort = (typeof productSorts)[number];

/** Query for GET /api/products. Arrays are sent comma-separated; prices are cents. */
export type ProductQuery = {
  page?: number;
  pageSize?: number;
  q?: string;
  brands?: string[];
  sizes?: number[];
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  sort?: ProductSort;
};

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export type CartLine = {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  brand: string;
  colorway: string;
  /** URL of the product's first image, or null. */
  image: string | null;
  sizeUs: number;
  sizeEu: number;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  availableQuantity: number;
  /** False when `availableQuantity < quantity` or the product was deactivated. */
  isAvailable: boolean;
};

export type Cart = {
  /** Null until the first item is added. */
  id: string | null;
  items: CartLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
};

export type AddCartItemBody = { variantId: string; quantity?: number };
export type UpdateCartItemBody = { quantity: number };

// ---------------------------------------------------------------------------
// Orders and checkout
// ---------------------------------------------------------------------------

export const orderStatuses = ['pending', 'paid', 'authenticating', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export type ShippingAddress = {
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  phone?: string;
};

export type OrderItem = {
  id: string;
  productId: string;
  variantId: string;
  productTitle: string;
  sku: string;
  sizeUs: number;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type Order = {
  id: string;
  userId: string;
  status: OrderStatus;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  shippingAddress: ShippingAddress;
  items: OrderItem[];
  paymentIntentId: string | null;
  reservationExpiresAt: string | null;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
};

export type OrderList = Paginated<Order>;

export type Payment = {
  provider: 'stripe' | 'dev';
  paymentIntentId: string;
  clientSecret: string | null;
  devMode: boolean;
  devInstructions?: string;
};

/** POST /api/checkout body. Send with an `Idempotency-Key` header (8-128 chars of [A-Za-z0-9._:-]). */
export type CheckoutBody = {
  shippingAddress: ShippingAddress;
  /** Omit to check out the server-side cart. */
  items?: { variantId: string; quantity: number }[];
};

/** The `CheckoutResponse` component. 201 for a new order, 200 with `replayed: true` for a retry. */
export type CheckoutResult = { order: Order; payment: Payment | null; replayed: boolean };

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export type UserRole = 'customer' | 'admin';
export type User = { id: string; email: string; role: UserRole; createdAt: string };

export type AuthResult = { user: User; accessToken: string; tokenType: 'Bearer'; expiresIn: string };
export type RefreshResult = { accessToken: string; tokenType: 'Bearer'; expiresIn: string };

/** Claims inside the HS256 access token. */
export type AccessTokenClaims = { sub: string; email: string; role: UserRole; iat?: number; exp?: number };

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export type HealthCheck = { status: 'up' | 'down'; latencyMs: number; error?: string };
export type Health = {
  status: 'ok' | 'degraded';
  uptimeSeconds: number;
  timestamp: string;
  checks: { mysql: HealthCheck; redis: HealthCheck };
};

// ---------------------------------------------------------------------------
// Helpers for `*_cents` money and `images_json`
// ---------------------------------------------------------------------------

/** Integer cents to a decimal amount, for display maths only (e.g. 21500 -> 215). */
export const centsToAmount = (cents: number): number => cents / 100;

/** A decimal amount typed by a person to integer cents, rounding half-cents (e.g. 215.5 -> 21550). */
export const amountToCents = (amount: number): number => Math.round(amount * 100);

/** Whole-unit amount (as in filter inputs) to cents, or undefined when empty / not a number. */
export const optionalAmountToCents = (amount: number | string | undefined | null): number | undefined => {
  if (amount === undefined || amount === null || amount === '') return undefined;
  const n = Number(amount);
  return Number.isFinite(n) ? amountToCents(n) : undefined;
};

/** Sum of line totals, the way the backend computes `subtotalCents`. */
export const sumCents = (lines: { unitPriceCents: number; quantity: number }[]): number =>
  lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);

const formatters = new Map<string, Intl.NumberFormat>();
/** Format integer cents for display, e.g. formatCents(21500) -> "$215". Shows cents only when there are any. */
export function formatCents(cents: number, currency = 'USD', locale = 'en-US'): string {
  const whole = cents % 100 === 0;
  const key = `${locale}|${currency}|${whole}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { style: 'currency', currency: currency.toUpperCase(), minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
    formatters.set(key, f);
  }
  return f.format(cents / 100);
}

const isImage = (v: unknown): v is ProductImage =>
  typeof v === 'object' && v !== null && typeof (v as ProductImage).url === 'string';

/** `images_json` in either form (parsed array or raw JSON string) to a clean ProductImage array. */
export function normalizeImages(value: unknown): ProductImage[] {
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  return v.filter(isImage).map((i) => ({ url: i.url, alt: typeof i.alt === 'string' ? i.alt : '' }));
}

/** The summary `image` for a list of images (the first one). */
export const primaryImage = (images: unknown): ProductImage | null => normalizeImages(images)[0] ?? null;
