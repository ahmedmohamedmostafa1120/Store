import { useMemo, type ReactNode } from 'react';
import { ProductCard, ProductCardSkeleton } from '@/features/catalog/ProductCard';
import { useCatalogIndex } from '@/lib/queries';
import type { ProductSummary } from '@/lib/types';
import { useRecentlyViewed } from './recently-viewed';

export function Rail({ title, eyebrow, children }: { title: string; eyebrow?: string; children: ReactNode }) {
  return (
    <section className="mt-16 border-t border-line pt-8">
      {eyebrow ? <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">{eyebrow}</p> : null}
      <h2 className="mt-1 text-xl font-extrabold tracking-tightest">{title}</h2>
      <div className="-mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:-mx-6 md:gap-4 md:px-6">{children}</div>
    </section>
  );
}

const railItem = 'w-[240px] shrink-0 snap-start md:w-[280px]';

function score(a: ProductSummary, b: ProductSummary) {
  if (a.silhouette === b.silhouette) return 3;
  if (a.brand === b.brand && a.silhouette.split(' ')[0] === b.silhouette.split(' ')[0]) return 2;
  if (a.brand === b.brand) return 1;
  return 0;
}

export function ProductRails({ current }: { current: ProductSummary }) {
  const index = useCatalogIndex();
  const { items: recent } = useRecentlyViewed();

  const similar = useMemo(
    () =>
      (index.data ?? [])
        .filter((p) => p.id !== current.id && score(p, current) > 0)
        .sort((a, b) => score(b, current) - score(a, current) || Number(b.inStock) - Number(a.inStock))
        .slice(0, 10),
    [index.data, current],
  );
  const recentOthers = recent.filter((p) => p.id !== current.id).slice(0, 10);

  return (
    <>
      {index.isPending ? (
        <Rail title="Similar silhouettes" eyebrow={current.silhouette}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={railItem}>
              <ProductCardSkeleton />
            </div>
          ))}
        </Rail>
      ) : similar.length ? (
        <Rail title="Similar silhouettes" eyebrow={current.silhouette}>
          {similar.map((p) => (
            <div key={p.id} className={railItem}>
              <ProductCard product={p} />
            </div>
          ))}
        </Rail>
      ) : null}

      {recentOthers.length ? (
        <Rail title="Recently viewed">
          {recentOthers.map((p) => (
            <div key={p.id} className={railItem}>
              <ProductCard product={p} />
            </div>
          ))}
        </Rail>
      ) : null}
    </>
  );
}
