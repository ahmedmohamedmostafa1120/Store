import { eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { db, type Tx } from '../../db/client.js';
import { orders, paymentEvents, productVariants } from '../../db/schema.js';
import { invalidateCatalog } from '../../shared/cache.js';
import { isDuplicateKeyError } from '../../shared/errors.js';
import { withTransaction } from '../../shared/utils/tx.js';
import { loadOrderQuantities, lockVariants, releaseReservation } from '../orders/reservations.js';
import { stripe } from './stripe.client.js';

/** The subset of a Stripe event we rely on. */
export type PaymentEvent = {
  id: string;
  type: string;
  data: {
    object: {
      id: string;
      amount_received?: number | undefined;
      amount?: number | undefined;
      currency?: string | undefined;
      metadata?: Record<string, string> | undefined;
    };
  };
};

export type WebhookOutcome =
  | 'duplicate'
  | 'ignored'
  | 'order_not_found'
  | 'paid'
  | 'paid_after_expiry'
  | 'already_processed'
  | 'amount_mismatch'
  | 'refund_required'
  | 'payment_failed'
  | 'cancelled';

/**
 * Process one payment event exactly once.
 *
 * The event id is inserted into `payment_events` in the same transaction as its effects.
 * A redelivery (or a concurrent duplicate) collides on the primary key and is acknowledged
 * without re-applying anything, so stock is decremented at most once per payment.
 */
export async function processPaymentEvent(event: PaymentEvent, log: FastifyBaseLogger): Promise<WebhookOutcome> {
  let stockChanged = false;
  let refundIntentId: string | null = null;

  try {
    const outcome = await withTransaction(async (tx) => {
      const intent = event.data.object;
      const orderId = await resolveOrderId(tx, intent);

      let result: WebhookOutcome;
      switch (event.type) {
        case 'payment_intent.succeeded':
          result = orderId ? await markPaid(tx, orderId, intent, log) : 'order_not_found';
          break;
        case 'payment_intent.payment_failed':
          // Customer can retry with another card while the reservation is still held;
          // the sweeper releases stock if they never do.
          result = orderId ? 'payment_failed' : 'order_not_found';
          break;
        case 'payment_intent.canceled':
          result = orderId ? await cancelPending(tx, orderId) : 'order_not_found';
          break;
        default:
          result = 'ignored';
      }

      if (result === 'paid' || result === 'paid_after_expiry' || result === 'cancelled') {
        stockChanged = true;
      }
      if (result === 'refund_required') refundIntentId = intent.id;

      // Inserting last keeps the lock order consistent (order -> variants -> event).
      await tx.insert(paymentEvents).values({ id: event.id, type: event.type, orderId, outcome: result });
      return result;
    });

    if (stockChanged) await invalidateCatalog(log);
    if (refundIntentId && stripe) {
      // Paid after the hold expired and the pairs were sold to someone else.
      await stripe.refunds
        .create({ payment_intent: refundIntentId }, { idempotencyKey: `refund-${refundIntentId}` })
        .then(() => log.warn({ paymentIntentId: refundIntentId }, 'issued automatic refund for unfulfillable order'))
        .catch((err) => log.error({ err, paymentIntentId: refundIntentId }, 'automatic refund failed; refund manually'));
    }
    return outcome;
  } catch (err) {
    if (isDuplicateKeyError(err, 'PRIMARY')) return 'duplicate';
    throw err;
  }
}

async function resolveOrderId(tx: Tx, intent: PaymentEvent['data']['object']): Promise<string | null> {
  const fromMeta = intent.metadata?.orderId;
  if (fromMeta) {
    const [o] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.id, fromMeta)).limit(1);
    if (o) return o.id;
  }
  const [o] = await tx.select({ id: orders.id }).from(orders).where(eq(orders.paymentIntentId, intent.id)).limit(1);
  return o?.id ?? null;
}

async function markPaid(
  tx: Tx,
  orderId: string,
  intent: PaymentEvent['data']['object'],
  log: FastifyBaseLogger,
): Promise<WebhookOutcome> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
  if (!order) return 'order_not_found';

  const amount = intent.amount_received ?? intent.amount;
  if (amount !== order.totalCents || (intent.currency && intent.currency.toLowerCase() !== order.currency)) {
    log.error({ orderId, expected: order.totalCents, received: amount, currency: intent.currency }, 'payment amount mismatch');
    return 'amount_mismatch';
  }

  if (order.status !== 'pending' && order.status !== 'cancelled') return 'already_processed';

  const quantities = await loadOrderQuantities(tx, orderId);
  const variants = await lockVariants(tx, [...quantities.keys()]);
  const byId = new Map(variants.map((v) => [v.id, v]));

  if (order.status === 'pending') {
    // Normal path: convert the reservation into a sale, atomically for every line.
    for (const [variantId, qty] of quantities) {
      await tx
        .update(productVariants)
        .set({
          stockQuantity: sql`${productVariants.stockQuantity} - ${qty}`,
          reservedQuantity: sql`${productVariants.reservedQuantity} - ${qty}`,
        })
        .where(eq(productVariants.id, variantId));
    }
    await tx
      .update(orders)
      .set({ status: 'paid', paidAt: new Date(), reservationExpiresAt: null, paymentIntentId: intent.id })
      .where(eq(orders.id, orderId));
    return 'paid';
  }

  // Order was cancelled (hold expired) before payment landed. Fulfil it if the pairs are still free.
  if (order.cancelReason !== 'reservation_expired') return 'refund_required';
  const canFulfil = [...quantities].every(([id, qty]) => {
    const v = byId.get(id);
    return v && v.stockQuantity - v.reservedQuantity >= qty;
  });
  if (!canFulfil) {
    log.error({ orderId }, 'payment received for expired order but stock is gone; refund required');
    return 'refund_required';
  }
  for (const [variantId, qty] of quantities) {
    await tx
      .update(productVariants)
      .set({ stockQuantity: sql`${productVariants.stockQuantity} - ${qty}` })
      .where(eq(productVariants.id, variantId));
  }
  await tx
    .update(orders)
    .set({ status: 'paid', paidAt: new Date(), cancelledAt: null, cancelReason: null, paymentIntentId: intent.id })
    .where(eq(orders.id, orderId));
  return 'paid_after_expiry';
}

async function cancelPending(tx: Tx, orderId: string): Promise<WebhookOutcome> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
  if (!order || order.status !== 'pending') return 'ignored';
  await releaseReservation(tx, orderId, 'payment_canceled');
  return 'cancelled';
}
