import { useCallback } from 'react';
import { useStoredState } from '@/lib/storage';
import type { ProductDetail, ProductSummary } from '@/lib/types';

export function detailToSummary(p: ProductDetail): ProductSummary {
  const available = p.variants.filter((v) => v.inStock);
  return {
    id: p.id,
    slug: p.slug,
    sku: p.sku,
    title: p.title,
    brand: p.brand,
    silhouette: p.silhouette,
    colorway: p.colorway,
    releaseDate: p.releaseDate,
    basePriceCents: p.basePriceCents,
    fromPriceCents: available.length ? Math.min(...available.map((v) => v.priceCents)) : p.basePriceCents,
    image: p.images[0] ?? null,
    availableSizes: available.map((v) => v.sizeUs),
    inStock: available.length > 0,
    condition: p.condition,
  };
}

export function useRecentlyViewed() {
  const [items, setItems] = useStoredState<ProductSummary[]>('recently-viewed', []);
  const push = useCallback((p: ProductSummary) => setItems((prev) => [p, ...prev.filter((x) => x.id !== p.id)].slice(0, 12)), [setItems]);
  return { items, push };
}
