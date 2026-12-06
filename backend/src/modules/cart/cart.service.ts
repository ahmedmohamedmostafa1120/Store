import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env, isProd } from '../../config/env.js';
import { db, type Tx } from '../../db/client.js';
import { cartItems, carts, products, productVariants, type ProductImage } from '../../db/schema.js';
import { AppError, ErrorCode } from '../../shared/errors.js';
import { shippingFor, toSize } from '../../shared/utils/money.js';
import { withTransaction } from '../../shared/utils/tx.js';

export const GUEST_COOKIE = 'guest_session_id';
export const MAX_QTY_PER_LINE = 10;
const GUEST_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type CartOwner = { userId: string } | { guestSessionId: string };

/** Signed guest-session cookie value, or null if absent / tampered with. */
export function readGuestSession(req: FastifyRequest): string | null {
  const raw = req.cookies[GUEST_COOKIE];
  if (!raw) return null;
  const res = req.unsignCookie(raw);
  return res.valid && res.value && /^[A-Za-z0-9_-]{16,64}$/.test(res.value) ? res.value : null;
}

export function clearGuestSession(reply: FastifyReply): void {
  reply.clearCookie(GUEST_COOKIE, { path: '/' });
}

/**
 * Who owns the cart for this request: the logged-in user, else the guest session cookie.
 * With `create`, a new guest session is minted (and cookie set) for first-time visitors.
 */
export function resolveOwner(req: FastifyRequest, reply: FastifyReply, create: boolean): CartOwner | null {
  if (req.authUser) return { userId: req.authUser.sub };
  const existing = readGuestSession(req);
  if (existing) return { guestSessionId: existing };
  if (!create) return null;

  const guestSessionId = randomBytes(24).toString('base64url');
  reply.setCookie(GUEST_COOKIE, guestSessionId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    signed: true,
    maxAge: GUEST_COOKIE_MAX_AGE,
  });
  return { guestSessionId };
}

const ownerWhere = (o: CartOwner) =>
  'userId' in o ? eq(carts.userId, o.userId) : eq(carts.guestSessionId, o.guestSessionId);

export async function findCartId(owner: CartOwner, tx: Tx | typeof db = db): Promise<string | null> {
  const [row] = await tx.select({ id: carts.id }).from(carts).where(ownerWhere(owner)).limit(1);
  return row?.id ?? null;
}

/** Race-safe get-or-create, relying on the unique index on user_id / guest_session_id. */
export async function getOrCreateCartId(owner: CartOwner, tx: Tx | typeof db = db): Promise<string> {
  const existing = await findCartId(owner, tx);
  if (existing) return existing;
  await tx
    .insert(carts)
    .values({ id: randomUUID(), ...owner })
    .onDuplicateKeyUpdate({ set: { updatedAt: sql`${carts.updatedAt}` } });
  const id = await findCartId(owner, tx);
  if (!id) throw new Error('cart upsert failed');
  return id;
}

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

export type CartView = {
  id: string | null;
  items: CartLine[];
  itemCount: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
};

export const emptyCart = (): CartView => ({
  id: null,
  items: [],
  itemCount: 0,
  subtotalCents: 0,
  shippingCents: 0,
  totalCents: 0,
  currency: env.CURRENCY,
});

export async function getCartView(cartId: string | null, tx: Tx | typeof db = db): Promise<CartView> {
  if (!cartId) return emptyCart();
  const rows = await tx
    .select({
      id: cartItems.id,
      variantId: cartItems.variantId,
      quantity: cartItems.quantity,
      productId: products.id,
      slug: products.slug,
      title: products.title,
      brand: products.brand,
      colorway: products.colorway,
      images: products.imagesJson,
      isActive: products.isActive,
      sizeUs: productVariants.sizeUs,
      sizeEu: productVariants.sizeEu,
      stock: productVariants.stockQuantity,
      reserved: productVariants.reservedQuantity,
      unitPriceCents: sql<number>`COALESCE(${productVariants.priceOverrideCents}, ${products.basePriceCents})`.mapWith(Number),
    })
    .from(cartItems)
    .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(cartItems.createdAt);

  const items: CartLine[] = rows.map((r) => {
    const available = Math.max(0, r.stock - r.reserved);
    return {
      id: r.id,
      variantId: r.variantId,
      productId: r.productId,
      slug: r.slug,
      title: r.title,
      brand: r.brand,
      colorway: r.colorway,
      image: (r.images as ProductImage[])[0]?.url ?? null,
      sizeUs: toSize(r.sizeUs),
      sizeEu: toSize(r.sizeEu),
      quantity: r.quantity,
      unitPriceCents: r.unitPriceCents,
      lineTotalCents: r.unitPriceCents * r.quantity,
      availableQuantity: available,
      isAvailable: r.isActive && available >= r.quantity,
    };
  });
  const subtotalCents = items.reduce((s, i) => s + i.lineTotalCents, 0);
  const shippingCents = shippingFor(subtotalCents);
  return {
    id: cartId,
    items,
    itemCount: items.reduce((s, i) => s + i.quantity, 0),
    subtotalCents,
    shippingCents,
    totalCents: subtotalCents + shippingCents,
    currency: env.CURRENCY,
  };
}

async function loadSellableVariant(variantId: string, tx: Tx | typeof db = db) {
  const [v] = await tx
    .select({
      id: productVariants.id,
      stock: productVariants.stockQuantity,
      reserved: productVariants.reservedQuantity,
      isActive: products.isActive,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(eq(productVariants.id, variantId))
    .limit(1);
  if (!v) throw AppError.notFound('Variant');
  if (!v.isActive) throw AppError.conflict('This product is no longer available', ErrorCode.PRODUCT_UNAVAILABLE);
  return { ...v, available: Math.max(0, v.stock - v.reserved) };
}

function assertQuantity(requested: number, available: number) {
  if (requested > MAX_QTY_PER_LINE) {
    throw AppError.badRequest(`At most ${MAX_QTY_PER_LINE} pairs per size`, { max: MAX_QTY_PER_LINE });
  }
  if (requested > available) {
    throw AppError.conflict('Not enough stock for the requested quantity', ErrorCode.INSUFFICIENT_STOCK, {
      requested,
      available,
    });
  }
}

/**
 * Adding to cart validates against current availability but does not reserve stock;
 * reservation happens atomically at checkout.
 */
export async function addItem(owner: CartOwner, variantId: string, quantity: number): Promise<CartView> {
  return withTransaction(async (tx) => {
    const cartId = await getOrCreateCartId(owner, tx);
    const variant = await loadSellableVariant(variantId, tx);
    const [existing] = await tx
      .select({ quantity: cartItems.quantity })
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, variantId)))
      .for('update');
    assertQuantity((existing?.quantity ?? 0) + quantity, variant.available);

    await tx
      .insert(cartItems)
      .values({ id: randomUUID(), cartId, variantId, quantity })
      .onDuplicateKeyUpdate({ set: { quantity: sql`${cartItems.quantity} + ${quantity}` } });
    await tx.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
    return getCartView(cartId, tx);
  });
}

export async function updateItem(owner: CartOwner, itemId: string, quantity: number): Promise<CartView> {
  return withTransaction(async (tx) => {
    const cartId = await findCartId(owner, tx);
    if (!cartId) throw AppError.notFound('Cart item');
    const [item] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)))
      .limit(1);
    if (!item) throw AppError.notFound('Cart item');
    const variant = await loadSellableVariant(item.variantId, tx);
    assertQuantity(quantity, variant.available);
    await tx.update(cartItems).set({ quantity }).where(eq(cartItems.id, itemId));
    return getCartView(cartId, tx);
  });
}

export async function removeItem(owner: CartOwner, itemId: string): Promise<CartView> {
  const cartId = await findCartId(owner);
  if (!cartId) throw AppError.notFound('Cart item');
  const [res] = await db.delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)));
  if (res.affectedRows === 0) throw AppError.notFound('Cart item');
  return getCartView(cartId);
}

export async function clearCart(owner: CartOwner): Promise<void> {
  const cartId = await findCartId(owner);
  if (cartId) await db.delete(cartItems).where(eq(cartItems.cartId, cartId));
}

/** On login/register, fold the guest cart into the user's cart (quantities summed, capped). */
export async function mergeGuestCart(guestSessionId: string, userId: string): Promise<void> {
  await withTransaction(async (tx) => {
    const guestCartId = await findCartId({ guestSessionId }, tx);
    if (!guestCartId) return;
    const userCartId = await getOrCreateCartId({ userId }, tx);
    const guestItems = await tx.select().from(cartItems).where(eq(cartItems.cartId, guestCartId));
    for (const item of guestItems) {
      await tx
        .insert(cartItems)
        .values({ id: randomUUID(), cartId: userCartId, variantId: item.variantId, quantity: Math.min(item.quantity, MAX_QTY_PER_LINE) })
        .onDuplicateKeyUpdate({
          set: { quantity: sql`LEAST(${cartItems.quantity} + ${item.quantity}, ${MAX_QTY_PER_LINE})` },
        });
    }
    await tx.delete(carts).where(eq(carts.id, guestCartId));
  });
}
