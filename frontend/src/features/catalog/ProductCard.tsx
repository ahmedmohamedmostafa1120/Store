import { useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { Price } from '@/components/ui/Price';
import { ProductImage } from '@/components/ui/ProductImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { useWishlist } from '@/features/wishlist/wishlist';
import { conditionLabels } from '@/lib/catalog';
import { cn } from '@/lib/cn';
import { formatPrice, releaseYear } from '@/lib/format';
import { productQuery } from '@/lib/queries';
import { fmtSize } from '@/lib/sizes';
import { resolveImage } from '@/lib/sneaker-art';
import type { ProductSummary } from '@/lib/types';

/**
 * Grid card. `colorways` are sibling products sharing the silhouette; hovering or tapping a
 * thumbnail swaps the card to that colorway in place (image, title, price, link).
 */
export function ProductCard({ product, colorways = [], priority }: { product: ProductSummary; colorways?: ProductSummary[]; priority?: boolean }) {
  const [selectedId, setSelectedId] = useState(product.id);
  const p = colorways.find((c) => c.id === selectedId) ?? product;
  const { has, toggle } = useWishlist();
  const qc = useQueryClient();
  const saved = has(p.id);
  const img = resolveImage(p.image, p);
  const underRetail = p.inStock && p.fromPriceCents < p.basePriceCents;
  const lowStock = p.inStock && p.availableSizes.length > 0 && p.availableSizes.length <= 3;
  const prefetch = () => qc.prefetchQuery(productQuery(p.slug));
  const swatches = colorways.length > 1 ? colorways.slice(0, 5) : [];

  return (
    <article className="group relative flex flex-col border border-line bg-surface transition-colors hover:border-ink" onMouseEnter={prefetch} onFocus={prefetch}>
      <Link to={`/product/${p.slug}`} className="block" aria-label={p.title}>
        <ProductImage src={img.src} alt={img.alt} priority={priority} />
      </Link>

      <div className="pointer-events-none absolute left-2 top-2 flex flex-col items-start gap-1">
        {underRetail ? <Badge tone="sale">Under retail</Badge> : null}
        {!p.inStock ? <Badge tone="dark">Sold out</Badge> : null}
        {p.condition && p.condition !== 'new' ? <Badge>{conditionLabels[p.condition]}</Badge> : null}
      </div>
      <button
        type="button"
        onClick={() => toggle(p)}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${p.title} from saved` : `Save ${p.title}`}
        className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center text-ink hover:bg-surface"
      >
        <Bookmark size={18} strokeWidth={1.5} className={cn(saved && 'fill-ink')} />
      </button>

      {swatches.length ? (
        <div className="flex h-12 items-center gap-1 overflow-hidden border-t border-line px-2" role="group" aria-label="Colorways">
          {swatches.map((c) => {
            const t = resolveImage(c.image, c);
            return (
              <button
                key={c.id}
                type="button"
                onMouseEnter={() => setSelectedId(c.id)}
                onFocus={() => setSelectedId(c.id)}
                onClick={() => setSelectedId(c.id)}
                aria-label={`Show ${c.colorway}`}
                aria-pressed={c.id === p.id}
                className={cn('h-9 w-10 shrink-0 border bg-studio md:w-12', c.id === p.id ? 'border-ink' : 'border-transparent hover:border-line-strong')}
              >
                <img src={t.src} alt="" className="h-full w-full object-contain" />
              </button>
            );
          })}
          {colorways.length > 5 ? <span className="ml-1 font-mono text-[11px] text-subtle">+{colorways.length - 5}</span> : null}
        </div>
      ) : (
        <div className="h-12 border-t border-line" aria-hidden />
      )}

      <Link to={`/product/${p.slug}`} className="flex flex-1 flex-col border-t border-line p-3">
        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-subtle">
          <span className="truncate uppercase">{p.brand}</span>
          <span>{releaseYear(p.releaseDate)}</span>
        </div>
        <h3 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 tracking-tight">{p.title}</h3>
        <p className="mt-0.5 truncate text-xs text-muted">{p.colorway}</p>
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          {p.inStock ? (
            <span className="flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-subtle">From</span>
              <Price cents={p.fromPriceCents} retailCents={p.basePriceCents} size="md" showTag={false} />
            </span>
          ) : (
            <span className="flex flex-col">
              <span className="text-[10px] uppercase tracking-wider text-subtle">Retail</span>
              <span className="font-bold tabular-nums text-subtle">{formatPrice(p.basePriceCents)}</span>
            </span>
          )}
          <span className={cn('font-mono text-[11px]', lowStock ? 'text-accent' : 'text-subtle')}>
            {!p.inStock ? '0 sizes' : lowStock ? `${p.availableSizes.length} size${p.availableSizes.length > 1 ? 's' : ''} left` : `US ${fmtSize(Math.min(...p.availableSizes))}–${fmtSize(Math.max(...p.availableSizes))}`}
          </span>
        </div>
      </Link>
    </article>
  );
}

/** Same box model as ProductCard so swapping skeleton → card causes no layout shift. */
export function ProductCardSkeleton() {
  return (
    <div className="flex flex-col border border-line bg-surface" aria-hidden>
      <Skeleton className="aspect-[4/3] w-full" />
      <div className="h-12 border-t border-line" />
      <div className="border-t border-line p-3">
        <Skeleton className="h-[16.5px] w-1/3" />
        <Skeleton className="mt-1 h-10 w-full" />
        <Skeleton className="mt-0.5 h-4 w-2/3" />
        <div className="flex items-end justify-between pt-3">
          <Skeleton className="h-[39px] w-16" />
          <Skeleton className="h-4 w-20" />
        </div>
      </div>
    </div>
  );
}
