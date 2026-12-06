import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { cartItems, orderItems, orders, products, productVariants, type ShippingAddress } from '../../db/schema.js';
import { invalidateCatalog } from '../../shared/cache.js';
import { AppError, ErrorCode, isDuplicateKeyError } from '../../shared/errors.js';
import { redis } from '../../shared/redis.js';
import { shippingFor } from '../../shared/utils/money.js';
import { withTransaction } from '../../shared/utils/tx.js';
import { findCartId } from '../cart/cart.service.js';
import { ensurePaymentIntent, type PaymentInfo } from '../payments/stripe.client.js';
import { loadOrderView, type OrderView } from './orders.service.js';
import { lockVariants } from './reservations.js';

export type CheckoutInput = {
  userId: string;
  idempotencyKey: string;
  shippingAddress: ShippingAddress;
  items?: { variantId: string; quantity: number }[] | undefined;
};

export type CheckoutResult = { order: OrderView; payment: PaymentInfo | null; replayed: boolean };

const LOCK_TTL_MS = 30_000;

function requestHash(input: CheckoutInput): string {
  const items = input.items ? [...input.items].sort((a, b) => a.variantId.localeCompare(b.variantId)) : 'cart';
  return createHash('sha256')
    .update(JSON.stringify({ userId: input.userId, items, shippingAddress: input.shippingAddress }))
    .digest('hex');
}

/**
 * Checkout with an inventory reservation that cannot oversell:
 *
 *  1. Idempotency: a prior order with this key is returned as-is (same user + payload) or rejected.
 *     A short Redis lock stops two in-flight requests with the same key from racing; the UNIQUE
 *     index on orders.idempotency_key is the final guarantee.
 *  2. In one InnoDB transaction, `SELECT ... FROM product_variants WHERE id IN (...) FOR UPDATE`
 *     locks every target size (in id order, to avoid deadlocks). Availability is checked against
 *     the locked rows, then reserved_quantity is incremented. A concurrent checkout for the last
 *     pair blocks on the lock and then sees zero availability.
 *  3. The hold lasts RESERVATION_TTL_MINUTES; the sweeper releases it if payment never arrives.
 */
export async function checkout(input: CheckoutInput, log: FastifyBaseLogger): Promise<CheckoutResult> {
  const hash = requestHash(input);

  const replay = await findExisting(input, hash);
  if (replay) return replay;

  const lockKey = `idem:checkout:${input.idempotencyKey}`;
  const lockToken = randomUUID();
  const locked = await redis.set(lockKey, lockToken, 'PX', LOCK_TTL_MS, 'NX');
  if (locked !== 'OK') {
    throw AppError.conflict('A request with this Idempotency-Key is already being processed', ErrorCode.IDEMPOTENCY_KEY_IN_PROGRESS);
  }

  try {
    // Re-check now that we hold the lock: the previous holder may have just finished.
    const again = await findExisting(input, hash);
    if (again) return again;

    let orderId: string;
    try {
      orderId = await reserveAndCreateOrder(input, hash);
    } catch (err) {
      if (isDuplicateKeyError(err, 'orders_idempotency_key_unique')) {
        const existing = await findExisting(input, hash);
        if (existing) return existing;
      }
      throw err;
    }

    await invalidateCatalog(log);
    const payment = await attachPayment(orderId, log);
    return { order: await loadOrderView(orderId), payment, replayed: false };
  } finally {
    // Release only our own lock (compare-and-delete).
    await redis
      .eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, lockKey, lockToken)
      .catch((err) => log.warn({ err }, 'failed to release idempotency lock'));
  }
}

async function findExisting(input: CheckoutInput, hash: string): Promise<CheckoutResult | null> {
  const [existing] = await db.select().from(orders).where(eq(orders.idempotencyKey, input.idempotencyKey)).limit(1);
  if (!existing) return null;
  if (existing.userId !== input.userId || existing.requestHash !== hash) {
    throw new AppError(
      422,
      ErrorCode.IDEMPOTENCY_KEY_REUSED,
      'This Idempotency-Key was already used for a different request. Use a new key for a new checkout.',
    );
  }
  let payment: PaymentInfo | null = null;
  if (existing.status === 'pending') {
    payment = await attachPayment(existing.id).catch(() => null);
  }
  return { order: await loadOrderView(existing.id), payment, replayed: true };
}

async function reserveAndCreateOrder(input: CheckoutInput, hash: string): Promise<string> {
  return withTransaction(async (tx) => {
    // Resolve what to buy: explicit items, or the user's cart.
    let fromCartId: string | null = null;
    let wanted: { variantId: string; quantity: number }[];
    if (input.items) {
      wanted = input.items;
    } else {
      fromCartId = await findCartId({ userId: input.userId }, tx);
      wanted = fromCartId
        ? await tx
            .select({ variantId: cartItems.variantId, quantity: cartItems.quantity })
            .from(cartItems)
            .where(eq(cartItems.cartId, fromCartId))
        : [];
    }
    const quantities = new Map<string, number>();
    for (const w of wanted) quantities.set(w.variantId, (quantities.get(w.variantId) ?? 0) + w.quantity);
    if (quantities.size === 0) throw new AppError(400, ErrorCode.CART_EMPTY, 'Your cart is empty');

    const variantIds = [...quantities.keys()];
    const locked = await lockVariants(tx, variantIds); // SELECT ... FOR UPDATE
    const productRows = locked.length
      ? await tx
          .select()
          .from(products)
          .where(inArray(products.id, [...new Set(locked.map((v) => v.productId))]))
      : [];
    const productById = new Map(productRows.map((p) => [p.id, p]));
    const variantById = new Map(locked.map((v) => [v.id, v]));

    const problems: { variantId: string; requested: number; available: number; reason: string }[] = [];
    const lines: (typeof orderItems.$inferInsert)[] = [];
    const orderId = randomUUID();

    for (const [variantId, qty] of quantities) {
      const v = variantById.get(variantId);
      const p = v && productById.get(v.productId);
      if (!v || !p) {
        problems.push({ variantId, requested: qty, available: 0, reason: 'not_found' });
        continue;
      }
      const available = v.stockQuantity - v.reservedQuantity;
      if (!p.isActive) {
        problems.push({ variantId, requested: qty, available: 0, reason: 'unavailable' });
      } else if (available < qty) {
        problems.push({ variantId, requested: qty, available: Math.max(0, available), reason: 'insufficient_stock' });
      } else {
        const unit = v.priceOverrideCents ?? p.basePriceCents;
        lines.push({
          id: randomUUID(),
          orderId,
          productId: p.id,
          variantId,
          productTitle: p.title,
          sku: p.sku,
          sizeUs: v.sizeUs,
          quantity: qty,
          unitPriceCents: unit,
          lineTotalCents: unit * qty,
        });
      }
    }
    if (problems.length) {
      throw AppError.conflict('Some items are no longer available in the requested quantity', ErrorCode.INSUFFICIENT_STOCK, {
        items: problems,
      });
    }

    for (const line of lines) {
      const v = variantById.get(line.variantId)!;
      await tx
        .update(productVariants)
        .set({ reservedQuantity: v.reservedQuantity + line.quantity })
        .where(eq(productVariants.id, line.variantId));
    }

    const subtotalCents = lines.reduce((s, l) => s + l.lineTotalCents, 0);
    const shippingCents = shippingFor(subtotalCents);
    await tx.insert(orders).values({
      id: orderId,
      userId: input.userId,
      status: 'pending',
      subtotalCents,
      shippingCents,
      totalCents: subtotalCents + shippingCents,
      currency: env.CURRENCY,
      idempotencyKey: input.idempotencyKey,
      requestHash: hash,
      shippingAddressJson: input.shippingAddress,
      reservationExpiresAt: new Date(Date.now() + env.RESERVATION_TTL_MINUTES * 60_000),
    });
    await tx.insert(orderItems).values(lines);

    if (fromCartId) {
      await tx
        .delete(cartItems)
        .where(and(eq(cartItems.cartId, fromCartId), inArray(cartItems.variantId, variantIds)));
    }
    return orderId;
  });
}

/** Create/fetch the PaymentIntent outside the DB transaction (never hold row locks across network calls). */
async function attachPayment(orderId: string, log?: FastifyBaseLogger): Promise<PaymentInfo | null> {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o) return null;
  try {
    const payment = await ensurePaymentIntent(o);
    if (o.paymentIntentId !== payment.paymentIntentId) {
      await db.update(orders).set({ paymentIntentId: payment.paymentIntentId }).where(eq(orders.id, orderId));
    }
    return payment;
  } catch (err) {
    // The order and reservation stand; retrying checkout with the same Idempotency-Key retries this.
    log?.error({ err, orderId }, 'failed to create payment intent');
    return null;
  }
}
