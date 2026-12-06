import type {
  ApiErrorBody,
  AuthResult,
  Cart,
  CatalogFacets,
  CheckoutResult,
  Order,
  OrderList,
  OrderStatus,
  ProductDetail,
  ProductList,
  ProductQuery,
  ShippingAddress,
  User,
} from './types';

export type CheckoutInput = {
  shippingAddress: ShippingAddress;
  /** Omit to check out the server-side cart (the backend's default). */
  items?: { variantId: string; quantity: number }[];
};

/** Everything the UI needs from a backend. Implemented by the HTTP client and the mock layer. */
export interface StoreApi {
  listProducts(query: ProductQuery): Promise<ProductList>;
  getFilters(): Promise<CatalogFacets>;
  getProduct(idOrSlug: string): Promise<ProductDetail>;

  getCart(): Promise<Cart>;
  addToCart(variantId: string, quantity?: number): Promise<Cart>;
  updateCartItem(itemId: string, quantity: number): Promise<Cart>;
  removeCartItem(itemId: string): Promise<Cart>;
  clearCart(): Promise<void>;

  register(email: string, password: string): Promise<AuthResult>;
  login(email: string, password: string): Promise<AuthResult>;
  logout(): Promise<void>;
  /** Resume a session from the refresh cookie (API) or storage (mock). */
  restoreSession(): Promise<User | null>;

  checkout(input: CheckoutInput, idempotencyKey: string): Promise<CheckoutResult>;
  listOrders(params?: { page?: number; pageSize?: number; status?: OrderStatus }): Promise<OrderList>;
  getOrder(id: string): Promise<Order>;
  cancelOrder(id: string): Promise<Order>;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
    public requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static fromBody(status: number, body: Partial<ApiErrorBody> | null): ApiError {
    return new ApiError(status, body?.code ?? 'HTTP_ERROR', body?.message ?? `Request failed (${status})`, body?.details, body?.requestId);
  }
}

/** True when the request never reached the server (offline, CORS, DNS, refused). */
export const isNetworkError = (e: unknown) => e instanceof TypeError || (e instanceof DOMException && e.name === 'AbortError');
