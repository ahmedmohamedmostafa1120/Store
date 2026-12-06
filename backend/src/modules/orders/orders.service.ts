import { and, count, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { db, type Tx } from '../../db/client.js';
import { orderItems, orders, productVariants, type OrderStatus, type ShippingAddress } from '../../db/schema.js';
import { AppError, ErrorCode } from '../../shared/errors.js';
import { toSize } from '../../shared/utils/money.js';
import { withTransaction } from '../../shared/utils/tx.js';
import { loadOrderQuantities, lockVariants, releaseReservation } from './reservations.js';

type OrderRow = typeof orders.$inferSelect;
type ItemRow = typeof orderItems.$inferSelect;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toOrderView(o: OrderRow, items: ItemRow[]) {
  return {
    id: o.id,
    userId: o.userId,
    status: o.status,
    subtotalCents: o.subtotalCents,
    shippingCents: o.shippingCents,
    totalCents: o.totalCents,
    currency: o.currency,
    shippingAddress: o.shippingAddressJson as ShippingAddress,
    items: items.map((i) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      productTitle: i.productTitle,
      sku: i.sku,
      sizeUs: toSize(i.sizeUs),
      quantity: i.quantity,
      unitPriceCents: i.unitPriceCents,
      lineTotalCents: i.lineTotalCents,
    })),
    paymentIntentId: o.paymentIntentId,
    reservationExpiresAt: o.status === 'pending' ? iso(o.reservationExpiresAt) : null,
    paidAt: iso(o.paidAt),
    cancelledAt: iso(o.cancelledAt),
    cancelReason: o.cancelReason,
    createdAt: o.createdAt.toISOString(),
  };
}
export type OrderView = ReturnType<typeof toOrderView>;

export async function loadOrderView(orderId: string, tx: Tx | typeof db = db): Promise<OrderView> {
  const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!o) throw AppError.notFound('Order');
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  return toOrderView(o, items);
}

export type Viewer = { userId: string; isAdmin: boolean };

export async function getOrderForViewer(orderId: string, viewer: Viewer): Promise<OrderView> {
  const view = await loadOrderView(orderId);
  // 404 rather than 403 so order ids can't be probed.
  if (!viewer.isAdmin && view.userId !== viewer.userId) throw AppError.notFound('Order');
  return view;
}

export async function listOrders(viewer: Viewer, q: { page: number; pageSize: number; status?: OrderStatus | undefined }) {
  const conds: SQL[] = [];
  if (!viewer.isAdmin) conds.push(eq(orders.userId, viewer.userId));
  if (q.status) conds.push(eq(orders.status, q.status));
  const where = conds.length ? and(...conds) : undefined;

  const [rows, [totalRow]] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize),
    db.select({ total: count() }).from(orders).where(where),
  ]);
  const ids = rows.map((r) => r.id);
  const items = ids.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, ids)) : [];
  const total = totalRow?.total ?? 0;
  return {
    items: rows.map((o) => toOrderView(o, items.filter((i) => i.orderId === o.id))),
    page: q.page,
    pageSize: q.pageSize,
    total,
    totalPages: Math.ceil(total / q.pageSize),
  };
}

/** Fulfilment state machine. 'paid' is only ever set by the payment webhook. */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['cancelled'],
  paid: ['authenticating', 'cancelled'],
  authenticating: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

/**
 * Change an order's status under a row lock. Cancelling a pending order releases its reservation;
 * cancelling a paid order (e.g. failed authentication) returns the pairs to stock.
 * Returns whether stock levels changed (so the caller can invalidate the catalog cache).
 */
export async function changeStatus(
  orderId: string,
  next: OrderStatus,
  opts: { viewer: Viewer; reason?: string | undefined; customerCancel?: boolean },
): Promise<{ order: OrderView; stockChanged: boolean }> {
  return withTransaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for('update');
    if (!o || (!opts.viewer.isAdmin && o.userId !== opts.viewer.userId)) throw AppError.notFound('Order');

    // The customer-facing cancel endpoint only works before payment, even for admins.
    const allowed = opts.customerCancel ? (o.status === 'pending' ? ['cancelled'] : []) : TRANSITIONS[o.status];
    if (!allowed.includes(next)) {
      throw AppError.conflict(`Cannot change order from '${o.status}' to '${next}'`, ErrorCode.INVALID_STATUS_TRANSITION, {
        from: o.status,
        to: next,
        allowed,
      });
    }

    let stockChanged = false;
    if (next === 'cancelled' && o.status === 'pending') {
      await releaseReservation(tx, orderId, opts.reason ?? (opts.viewer.isAdmin ? 'cancelled_by_admin' : 'cancelled_by_customer'));
      stockChanged = true;
    } else if (next === 'cancelled') {
      // Paid but not yet shipped: put the pairs back on the shelf. (Refunds are handled in Stripe.)
      const quantities = await loadOrderQuantities(tx, orderId);
      await lockVariants(tx, [...quantities.keys()]);
      for (const [variantId, qty] of quantities) {
        await tx
          .update(productVariants)
          .set({ stockQuantity: sql`${productVariants.stockQuantity} + ${qty}` })
          .where(eq(productVariants.id, variantId));
      }
      await tx
        .update(orders)
        .set({ status: 'cancelled', cancelledAt: new Date(), cancelReason: opts.reason ?? 'cancelled_by_admin' })
        .where(eq(orders.id, orderId));
      stockChanged = true;
    } else {
      await tx.update(orders).set({ status: next }).where(eq(orders.id, orderId));
    }

    return { order: await loadOrderView(orderId, tx), stockChanged };
  });
}
