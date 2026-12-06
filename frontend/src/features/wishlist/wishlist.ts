import { useCallback } from 'react';
import { useStoredState } from '@/lib/storage';
import type { ProductSummary } from '@/lib/types';

/** Wishlist is client-side (no backend endpoint); we keep the summary so the drawer renders instantly. */
export function useWishlist() {
  const [items, setItems] = useStoredState<ProductSummary[]>('wishlist', []);
  const has = useCallback((id: string) => items.some((p) => p.id === id), [items]);
  const toggle = useCallback(
    (p: ProductSummary) => setItems((prev) => (prev.some((x) => x.id === p.id) ? prev.filter((x) => x.id !== p.id) : [p, ...prev].slice(0, 100))),
    [setItems],
  );
  const remove = useCallback((id: string) => setItems((prev) => prev.filter((x) => x.id !== id)), [setItems]);
  return { items, has, toggle, remove };
}
