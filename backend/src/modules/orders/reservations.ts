import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { env } from '../../config/env.js';
import { db, type Tx } from '../../db/client.js';
import { orderItems, orders, productVariants } from '../../db/schema.js';
import { invalidateCatalog } from '../../shared/cache.js';
import { redis } from '../../shared/redis.js';
import { withTransaction } from '../../shared/utils/tx.js';

/** Sum quantities per variant (an order can't have duplicates, but be defensive). */
export async function loadOrderQuantities(tx: Tx, orderId: string): Promise<Map<string, number>> {
  const items = await tx
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  const byVariant = new Map<string, number>();
  for (const i of items) byVariant.set(i.variantId, (byVariant.get(i.variantId) ?? 0) + i.quantity);
  return byVariant;
}

/** Lock variant rows in a consistent (id) order so concurrent transactions can't deadlock. */
export async function lockVariants(tx: Tx, variantIds: string[]) {
  if (variantIds.length === 0) return [];
  return tx
    .select()
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds))
    .orderBy(asc(productVariants.id))
    .for('update');
}

/**
 * Give back the stock held by a pending order and cancel it. Must run inside a transaction
 * that has already locked the order row (SELECT ... FOR UPDATE) and confirmed status = 'pending'.
 */
export async function releaseReservation(tx: Tx, orderId: string, reason: string): Promise<void> {
  const quantities = await loadOrderQuantities(tx, orderId);
  await lockVariants(tx, [...quantities.keys()]);
  for (const [variantId, qty] of quantities) {
    await tx
      .update(productVariants)
      .set({ reservedQuantity: sql`GREATEST(CAST(${productVariants.reservedQuantity} AS SIGNED) - ${qty}, 0)` })
      .where(eq(productVariants.id, variantId));
  }
  await tx
    .update(orders)
    .set({ status: 'cancelled', cancelledAt: new Date(), cancelReason: reason, reservationExpiresAt: null })
    .where(eq(orders.id, orderId));
}

/** Release one expired reservation. Returns false if another worker/webhook got there first. */
async function releaseIfExpired(orderId: string): Promise<boolean> {
  return withTransaction(async (tx) => {
    // SKIP LOCKED: if a payment webhook is processing this order right now, leave it alone.
    const [order] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.status, 'pending'), lt(orders.reservationExpiresAt, sql`UTC_TIMESTAMP()`)))
      .for('update', { skipLocked: true });
    if (!order) return false;
    await releaseReservation(tx, orderId, 'reservation_expired');
    return true;
  });
}

const SWEEP_LOCK_KEY = 'lock:reservation-sweeper';
const SWEEP_BATCH = 200;
const SWEEP_LOCK_TTL_MS = 30_000;

/** One sweep: release every pending order whose 10-minute hold has lapsed. */
export async function sweepExpiredReservations(log: FastifyBaseLogger): Promise<number> {
  // Only one API instance sweeps at a time (lock held for the sweep's duration only);
  // row locks with SKIP LOCKED keep it correct even if two ever overlap.
  const token = randomUUID();
  const gotLock = await redis.set(SWEEP_LOCK_KEY, token, 'PX', SWEEP_LOCK_TTL_MS, 'NX').catch(() => 'OK');
  if (gotLock !== 'OK') return 0;

  let released = 0;
  try {
    for (;;) {
      const expired = await db
        .select({ id: orders.id })
        .from(orders)
        .where(and(eq(orders.status, 'pending'), lt(orders.reservationExpiresAt, sql`UTC_TIMESTAMP()`)))
        .orderBy(asc(orders.reservationExpiresAt))
        .limit(SWEEP_BATCH);
      let releasedThisBatch = 0;
      for (const { id } of expired) {
        try {
          if (await releaseIfExpired(id)) releasedThisBatch++;
        } catch (err) {
          log.error({ err, orderId: id }, 'failed to release expired reservation');
        }
      }
      released += releasedThisBatch;
      if (expired.length < SWEEP_BATCH || releasedThisBatch === 0) break;
    }
  } finally {
    await redis
      .eval("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, SWEEP_LOCK_KEY, token)
      .catch(() => undefined);
  }

  if (released > 0) {
    log.info({ released }, 'released expired inventory reservations');
    await invalidateCatalog(log);
  }
  return released;
}

/** Start the background sweeper. Returns a stop function for graceful shutdown. */
export function startReservationSweeper(log: FastifyBaseLogger): () => Promise<void> {
  const logger = log.child({ worker: 'reservation-sweeper' });
  let running: Promise<unknown> | null = null;
  const tick = () => {
    if (running) return; // never overlap runs
    running = sweepExpiredReservations(logger)
      .catch((err) => logger.error({ err }, 'reservation sweep failed'))
      .finally(() => {
        running = null;
      });
  };
  const timer = setInterval(tick, env.RESERVATION_SWEEP_INTERVAL_MS);
  timer.unref();
  setTimeout(tick, 2_000).unref(); // catch up shortly after boot
  logger.info({ intervalMs: env.RESERVATION_SWEEP_INTERVAL_MS }, 'reservation sweeper started');
  return async () => {
    clearInterval(timer);
    await running;
  };
}
