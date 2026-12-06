import type {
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
  /** Fold the guest cart into the signed-in user's cart (POST /api/cart/merge). Idempotent. */
  mergeCart(): Promise<Cart>;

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

export { ApiError, isNetworkError } from './api-client';
