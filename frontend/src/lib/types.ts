/**
 * Data shapes shared by the real API and the mock layer.
 * Every field without a "frontend extension" note mirrors the backend's response
 * schemas in /backend/src/modules/*\/*.schemas.ts. Money is always integer cents.
 */

export type ProductImage = { url: string; alt: string };

/** Frontend extension: the backend has no condition column, so API products are treated as "new". */
export type Condition = 'new' | 'new-no-box' | 'used';

export type ProductSummary = {
  id: string;
  slug: string;
  sku: string;
  title: string;
  brand: string;
  silhouette: string;
  colorway: string;
  releaseDate: string;
  /** Retail price. */
  basePriceCents: number;
  /** Lowest price among in-stock sizes (or base price if sold out). */
  fromPriceCents: number;
  image: ProductImage | null;
  availableSizes: number[];
  inStock: boolean;
  /** Frontend extension (mock data only). */
  condition?: Condition;
};

export type ProductList = {
  items: ProductSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type ProductVariant = {
  id: string;
  sizeUs: number;
  sizeEu: number;
  priceCents: number;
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
  images: ProductImage[];
  isActive: boolean;
  variants: ProductVariant[];
  createdAt: string;
  /** Frontend extension (mock data only). */
  condition?: Condition;
};

export type CatalogFacets = {
  brands: { brand: string; count: number }[];
  sizes: number[];
  priceRange: { minCents: number; maxCents: number };
};

export const productSorts = ['relevance', 'newest', 'release_date', 'price_asc', 'price_desc', 'title'] as const;
export type ProductSort = (typeof productSorts)[number];

/** Query the backend understands for GET /api/products. */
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

export type CartLine = {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  brand: string;
  colorway: string;
  image: string | null;
  sizeUs: number;
  sizeEu: number;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  availableQuantity: number;
  isAvailable: boolean;
};

export type Cart = {
  id: string | null;
  items: CartLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
};

export const orderStatuses = ['pending', 'paid', 'authenticating', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export type ShippingAddress = {
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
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

export type OrderList = { items: Order[]; page: number; pageSize: number; total: number; totalPages: number };

export type Payment = {
  provider: 'stripe' | 'dev';
  paymentIntentId: string;
  clientSecret: string | null;
  devMode: boolean;
  devInstructions?: string;
};

export type CheckoutResult = { order: Order; payment: Payment | null; replayed: boolean };

export type User = { id: string; email: string; role: 'customer' | 'admin'; createdAt: string };

export type AuthResult = { user: User; accessToken: string; tokenType: 'Bearer'; expiresIn: string };

/** Error body the backend always returns: `{ code, message, details?, requestId }`. */
export type ApiErrorBody = { code: string; message: string; details?: unknown; requestId?: string };
