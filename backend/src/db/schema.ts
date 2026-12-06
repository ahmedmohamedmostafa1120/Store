import { randomUUID } from 'node:crypto';
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';

/** UUID primary key stored as VARCHAR(36). */
const uuidPk = () =>
  varchar('id', { length: 36 })
    .primaryKey()
    .$defaultFn(() => randomUUID());

const createdAt = () => timestamp('created_at', { mode: 'date' }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`)
    .onUpdateNow();

export const userRoles = ['customer', 'admin'] as const;
export type UserRole = (typeof userRoles)[number];

export const orderStatuses = ['pending', 'paid', 'authenticating', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export type ProductImage = { url: string; alt: string };
export type ShippingAddress = {
  fullName: string;
  line1: string;
  line2?: string | undefined;
  city: string;
  state?: string | undefined;
  postalCode: string;
  country: string;
  phone?: string | undefined;
};

// ---------------------------------------------------------------------------
// users / auth
// ---------------------------------------------------------------------------
export const users = mysqlTable('users', {
  id: uuidPk(),
  email: varchar('email', { length: 255 }).notNull().unique('users_email_unique'),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: mysqlEnum('role', userRoles).notNull().default('customer'),
  createdAt: createdAt(),
});

/** Refresh tokens are stored as SHA-256 hashes and rotated on every use. */
export const refreshTokens = mysqlTable(
  'refresh_tokens',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    familyId: varchar('family_id', { length: 36 }).notNull(),
    expiresAt: timestamp('expires_at', { mode: 'date' }).notNull(),
    revokedAt: timestamp('revoked_at', { mode: 'date' }),
    replacedById: varchar('replaced_by_id', { length: 36 }),
    userAgent: varchar('user_agent', { length: 255 }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('refresh_tokens_token_hash_unique').on(t.tokenHash),
    index('refresh_tokens_user_idx').on(t.userId),
    index('refresh_tokens_family_idx').on(t.familyId),
  ],
);

// ---------------------------------------------------------------------------
// catalog
// ---------------------------------------------------------------------------
export const products = mysqlTable(
  'products',
  {
    id: uuidPk(),
    slug: varchar('slug', { length: 255 }).notNull().unique('products_slug_unique'),
    sku: varchar('sku', { length: 64 }).notNull().unique('products_sku_unique'),
    title: varchar('title', { length: 255 }).notNull(),
    brand: varchar('brand', { length: 100 }).notNull(),
    silhouette: varchar('silhouette', { length: 100 }).notNull(),
    description: text('description').notNull(),
    colorway: varchar('colorway', { length: 100 }).notNull(),
    releaseDate: date('release_date', { mode: 'string' }).notNull(),
    basePriceCents: int('base_price_cents', { unsigned: true }).notNull(),
    imagesJson: json('images_json').$type<ProductImage[]>().notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    index('products_brand_idx').on(t.brand),
    // Composite indexes on the common filter + sort combinations of the catalog listing.
    index('products_active_release_idx').on(t.isActive, t.releaseDate),
    index('products_active_price_idx').on(t.isActive, t.basePriceCents),
    index('products_active_brand_price_idx').on(t.isActive, t.brand, t.basePriceCents),
    index('products_active_created_idx').on(t.isActive, t.createdAt),
    // FULLTEXT(title, brand, sku) is created in a custom SQL migration (drizzle-kit does not model FULLTEXT).
  ],
);

export const productVariants = mysqlTable(
  'product_variants',
  {
    id: uuidPk(),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sizeUs: decimal('size_us', { precision: 4, scale: 1 }).notNull(),
    sizeEu: decimal('size_eu', { precision: 4, scale: 1 }).notNull(),
    stockQuantity: int('stock_quantity', { unsigned: true }).notNull().default(0),
    reservedQuantity: int('reserved_quantity', { unsigned: true }).notNull().default(0),
    priceOverrideCents: int('price_override_cents', { unsigned: true }),
  },
  (t) => [
    uniqueIndex('product_variants_product_size_unique').on(t.productId, t.sizeUs),
    // Size filter: find products with available stock in a given size.
    index('product_variants_size_product_idx').on(t.sizeUs, t.productId),
    check('product_variants_reserved_lte_stock', sql`${t.reservedQuantity} <= ${t.stockQuantity}`),
  ],
);

// ---------------------------------------------------------------------------
// carts
// ---------------------------------------------------------------------------
export const carts = mysqlTable(
  'carts',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }),
    guestSessionId: varchar('guest_session_id', { length: 64 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('carts_user_unique').on(t.userId),
    uniqueIndex('carts_guest_session_unique').on(t.guestSessionId),
    index('carts_updated_idx').on(t.updatedAt),
    // "user_id OR guest_session_id" is enforced in the cart service: MySQL forbids CHECK
    // constraints on columns that carry an ON DELETE CASCADE foreign key.
  ],
);

export const cartItems = mysqlTable(
  'cart_items',
  {
    id: uuidPk(),
    cartId: varchar('cart_id', { length: 36 })
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    variantId: varchar('variant_id', { length: 36 })
      .notNull()
      .references(() => productVariants.id, { onDelete: 'cascade' }),
    quantity: int('quantity', { unsigned: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('cart_items_cart_variant_unique').on(t.cartId, t.variantId)],
);

// ---------------------------------------------------------------------------
// orders
// ---------------------------------------------------------------------------
export const orders = mysqlTable(
  'orders',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: mysqlEnum('status', orderStatuses).notNull().default('pending'),
    subtotalCents: int('subtotal_cents', { unsigned: true }).notNull(),
    shippingCents: int('shipping_cents', { unsigned: true }).notNull(),
    totalCents: int('total_cents', { unsigned: true }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull().default('usd'),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull().unique('orders_idempotency_key_unique'),
    /** SHA-256 of the checkout request, so a reused Idempotency-Key with a different payload is rejected. */
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    shippingAddressJson: json('shipping_address_json').$type<ShippingAddress>().notNull(),
    paymentIntentId: varchar('payment_intent_id', { length: 255 }),
    /** While status = 'pending', stock is held in product_variants.reserved_quantity until this time. */
    reservationExpiresAt: timestamp('reservation_expires_at', { mode: 'date' }),
    paidAt: timestamp('paid_at', { mode: 'date' }),
    cancelledAt: timestamp('cancelled_at', { mode: 'date' }),
    cancelReason: varchar('cancel_reason', { length: 255 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('orders_user_created_idx').on(t.userId, t.createdAt),
    // Used by the reservation sweeper: pending orders whose hold expired.
    index('orders_status_reservation_idx').on(t.status, t.reservationExpiresAt),
    uniqueIndex('orders_payment_intent_unique').on(t.paymentIntentId),
  ],
);

export const orderItems = mysqlTable(
  'order_items',
  {
    id: uuidPk(),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    variantId: varchar('variant_id', { length: 36 })
      .notNull()
      .references(() => productVariants.id, { onDelete: 'restrict' }),
    // Snapshot of what was bought, so later catalog edits don't rewrite order history.
    productTitle: varchar('product_title', { length: 255 }).notNull(),
    sku: varchar('sku', { length: 64 }).notNull(),
    sizeUs: decimal('size_us', { precision: 4, scale: 1 }).notNull(),
    quantity: int('quantity', { unsigned: true }).notNull(),
    unitPriceCents: int('unit_price_cents', { unsigned: true }).notNull(),
    lineTotalCents: int('line_total_cents', { unsigned: true }).notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId), index('order_items_variant_idx').on(t.variantId)],
);

/** Processed payment-provider webhook events, for idempotent deduplication. */
export const paymentEvents = mysqlTable(
  'payment_events',
  {
    id: varchar('id', { length: 255 }).primaryKey(),
    provider: varchar('provider', { length: 32 }).notNull().default('stripe'),
    type: varchar('type', { length: 128 }).notNull(),
    orderId: varchar('order_id', { length: 36 }),
    outcome: varchar('outcome', { length: 64 }).notNull(),
    processedAt: createdAt(),
  },
  (t) => [index('payment_events_order_idx').on(t.orderId)],
);

// ---------------------------------------------------------------------------
// relations (for the relational query API)
// ---------------------------------------------------------------------------
export const productsRelations = relations(products, ({ many }) => ({ variants: many(productVariants) }));
export const productVariantsRelations = relations(productVariants, ({ one }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
}));
export const cartsRelations = relations(carts, ({ many }) => ({ items: many(cartItems) }));
export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }),
  variant: one(productVariants, { fields: [cartItems.variantId], references: [productVariants.id] }),
}));
export const ordersRelations = relations(orders, ({ many }) => ({ items: many(orderItems) }));
export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}));
