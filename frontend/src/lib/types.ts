/**
 * App-wide data shapes. The API contract lives in `@/types/api` (mirrors the backend's Zod
 * schemas); this module re-exports it and adds the few fields only the mock catalog fills in.
 */
import type { ProductDetail as ApiProductDetail, ProductSummary as ApiProductSummary } from '@/types/api';

export type {
  ApiErrorBody,
  AuthResult,
  Cart,
  CartLine,
  CatalogFacets,
  CheckoutResult,
  Order,
  OrderItem,
  OrderList,
  OrderStatus,
  Payment,
  ProductImage,
  ProductList as ApiProductList,
  ProductQuery,
  ProductSort,
  ProductVariant,
  ShippingAddress,
  User,
} from '@/types/api';
export { orderStatuses, productSorts } from '@/types/api';

/** Frontend extension: the backend has no condition column, so API products are treated as "new". */
export type Condition = 'new' | 'new-no-box' | 'used';

/** API summary plus the mock-only `condition`. */
export type ProductSummary = ApiProductSummary & { condition?: Condition };
export type ProductDetail = ApiProductDetail & { condition?: Condition };
export type ProductList = { items: ProductSummary[]; page: number; pageSize: number; total: number; totalPages: number };
