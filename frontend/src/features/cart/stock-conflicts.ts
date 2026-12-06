/**
 * Out-of-stock races. Two shoppers can go for the last pair at once: the backend locks rows at
 * checkout and the loser gets `409 INSUFFICIENT_STOCK` with `details.items` listing every short
 * line ({ variantId, requested, available, reason }). Adding to the cart can 409 the same way with
 * `{ requested, available }`.
 *
 * On a 409 we remember the affected variant ids (so the size grids and cart lines can highlight
 * them anywhere in the app), then refetch the cart and the affected products so every screen shows
 * the real stock instead of a stale cache.
 */
import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { ApiError } from '@/lib/api';
import { qk } from '@/lib/queries';
import type { CartStockConflictDetails, CheckoutStockConflictDetails, StockProblem } from '@/types/api';
import type { Cart } from '@/lib/types';

// ---- flagged variants (module store) ----

let flagged = new Map<string, StockProblem>();
const subs = new Set<() => void>();
const notify = () => subs.forEach((s) => s());

export const stockConflicts = {
  flag(problems: StockProblem[]) {
    if (!problems.length) return;
    flagged = new Map(flagged);
    problems.forEach((p) => flagged.set(p.variantId, p));
    notify();
  },
  clear(variantIds?: string[]) {
    if (!flagged.size) return;
    flagged = variantIds ? new Map([...flagged].filter(([id]) => !variantIds.includes(id))) : new Map();
    notify();
  },
};

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
};

/** Variants that recently lost a stock race, keyed by variant id. */
export const useStockConflicts = () => useSyncExternalStore(subscribe, () => flagged, () => flagged);

// ---- reading 409s ----

const isCheckoutDetails = (d: unknown): d is CheckoutStockConflictDetails =>
  typeof d === 'object' && d !== null && Array.isArray((d as CheckoutStockConflictDetails).items);
const isCartDetails = (d: unknown): d is CartStockConflictDetails =>
  typeof d === 'object' && d !== null && typeof (d as CartStockConflictDetails).available === 'number';

/** True for the stock-related 409s (INSUFFICIENT_STOCK and PRODUCT_UNAVAILABLE). */
export const isStockConflict = (e: unknown): e is ApiError =>
  e instanceof ApiError && e.status === 409 && (e.code === 'INSUFFICIENT_STOCK' || e.code === 'PRODUCT_UNAVAILABLE');

/** The problem lines of a stock 409. `variantId` fills in for cart 409s, which don't name the variant. */
export function stockProblemsOf(e: unknown, variantId?: string): StockProblem[] {
  if (!isStockConflict(e)) return [];
  if (isCheckoutDetails(e.details)) return e.details.items;
  if (variantId) {
    const d = isCartDetails(e.details) ? e.details : { requested: 1, available: 0 };
    return [{ variantId, requested: d.requested, available: d.available, reason: e.code === 'PRODUCT_UNAVAILABLE' ? 'unavailable' : 'insufficient_stock' }];
  }
  return [];
}

/**
 * After a stock 409: flag the variants, then refetch the cart and every affected product detail
 * (plus listings, whose "in stock" sizes may have changed). Resolves with the fresh cart.
 */
export async function refreshStockAfterConflict(qc: QueryClient, problems: StockProblem[], extraSlugs: string[] = []): Promise<Cart | undefined> {
  stockConflicts.flag(problems);
  const before = qc.getQueryData<Cart>(qk.cart);
  const ids = new Set(problems.map((p) => p.variantId));
  const slugs = new Set([...extraSlugs, ...(before?.items.filter((l) => ids.has(l.variantId)).map((l) => l.slug) ?? [])]);

  await Promise.all([
    qc.refetchQueries({ queryKey: qk.cart, type: 'all' }),
    ...[...slugs].map((slug) => qc.refetchQueries({ queryKey: qk.product(slug), type: 'all' })),
  ]);
  qc.invalidateQueries({ queryKey: ['products', 'list'] });
  qc.invalidateQueries({ queryKey: qk.catalogIndex });
  return qc.getQueryData<Cart>(qk.cart);
}
