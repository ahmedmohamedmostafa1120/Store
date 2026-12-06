import { Bookmark, PackageCheck, RotateCcw, ShieldCheck, Truck } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useUi } from '@/app/ui-state';
import { Accordion } from '@/components/ui/Accordion';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorPanel } from '@/components/ui/ErrorBoundary';
import { ErrorState } from '@/components/ui/ErrorState';
import { Price } from '@/components/ui/Price';
import { Skeleton } from '@/components/ui/Skeleton';
import { useSavedSizes, useSizeSystem } from '@/features/account/preferences';
import { useAddToCart } from '@/features/cart/cart';
import { isStockConflict, refreshStockAfterConflict, stockConflicts, stockProblemsOf, useStockConflicts } from '@/features/cart/stock-conflicts';
import { useWishlist } from '@/features/wishlist/wishlist';
import { ApiError, errorMessage } from '@/lib/api';
import { conditionLabels } from '@/lib/catalog';
import { cn } from '@/lib/cn';
import { config } from '@/lib/config';
import { formatDate, formatPrice } from '@/lib/format';
import { qk, useProduct } from '@/lib/queries';
import type { ProductDetail } from '@/lib/types';
import { convertSize, fmtSize, usToEu } from '@/lib/sizes';
import { galleryImages } from '@/lib/sneaker-art';
import { Gallery } from './Gallery';
import { ProductRails } from './ProductRails';
import { detailToSummary, useRecentlyViewed } from './recently-viewed';
import { SizeSelector } from './SizeSelector';

export function ProductPage() {
  const { slug = '' } = useParams();
  const product = useProduct(slug);
  const { push } = useRecentlyViewed();
  const [savedSizes] = useSavedSizes();
  const [system, setSystem] = useSizeSystem();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const add = useAddToCart();
  const qc = useQueryClient();
  const conflicts = useStockConflicts();
  const { open } = useUi();
  const wishlist = useWishlist();
  const p = product.data;

  const summary = useMemo(() => (p ? detailToSummary(p) : null), [p]);

  useEffect(() => {
    if (summary) push(summary);
  }, [summary, push]);

  // Preselect the shopper's saved size when it's in stock.
  useEffect(() => {
    setSelectedId(null);
    add.reset();
    if (!p) return;
    const match = p.variants.find((v) => v.inStock && savedSizes.includes(v.sizeUs));
    if (match) setSelectedId(match.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);

  useEffect(() => {
    if (p) document.title = `${p.title} — ${config.brandName}`;
  }, [p]);

  if (product.isPending) return <ProductSkeleton />;
  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) {
      return <ErrorPanel title="Sneaker not found" message="This listing may have been removed. Browse the catalog for similar pairs." />;
    }
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-16">
        <ErrorState error={product.error} onRetry={() => product.refetch()} title="Could not load this sneaker" />
      </div>
    );
  }
  if (!p || !summary) return null;

  const selected = p.variants.find((v) => v.id === selectedId) ?? null;
  const images = galleryImages(p);
  const saved = wishlist.has(p.id);
  const allSoldOut = !summary.inStock;
  const condition = p.condition ?? 'new';

  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6">
      <nav aria-label="Breadcrumb" className="py-4 font-mono text-[11px] uppercase tracking-wider text-subtle">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link to="/shop" className="hover:text-ink">
              Shop
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link to={`/shop?brand=${encodeURIComponent(p.brand)}`} className="hover:text-ink">
              {p.brand}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link to={`/shop?silhouette=${encodeURIComponent(p.silhouette)}`} className="hover:text-ink">
              {p.silhouette}
            </Link>
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-7">
          <div className="lg:sticky lg:top-[calc(var(--header-h,64px)+24px)]">
            <Gallery images={images} />
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted">
            <span>{p.brand}</span>
            <span aria-hidden>·</span>
            <span>{p.silhouette}</span>
          </div>
          <h1 className="mt-2 text-[28px] font-extrabold leading-[1.1] tracking-tightest md:text-[34px]">{p.title}</h1>
          <p className="mt-2 text-sm text-muted">{p.colorway}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge mono>SKU {p.sku}</Badge>
            <Badge mono>Released {formatDate(p.releaseDate, { month: 'short', year: 'numeric' })}</Badge>
            <Badge>{conditionLabels[condition]}</Badge>
          </div>

          <div className="mt-6 border-t border-line pt-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-subtle">{selected ? `Price · ${system} ${convertSize(selected.sizeUs, system, selected.sizeEu)}` : allSoldOut ? 'Retail' : 'Lowest ask'}</p>
                <div className="mt-1">
                  <Price cents={selected?.priceCents ?? summary.fromPriceCents} retailCents={allSoldOut ? undefined : p.basePriceCents} size="xl" />
                </div>
              </div>
              <p className="pb-1 text-right font-mono text-[11px] text-subtle">Retail {formatPrice(p.basePriceCents)}</p>
            </div>
          </div>

          <div className="mt-6">
            <SizeSelector variants={p.variants} retailCents={p.basePriceCents} selectedId={selectedId} onSelect={(id) => (setSelectedId(id), add.reset())} system={system} onSystem={setSystem} savedSizes={savedSizes} flaggedIds={conflicts} />
          </div>

          <div className="mt-4 min-h-[44px] border border-line bg-surface px-4 py-2.5 font-mono text-xs" aria-live="polite">
            {selected ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  US {fmtSize(selected.sizeUs)} · UK {convertSize(selected.sizeUs, 'UK')} · EU {fmtSize(selected.sizeEu || usToEu(selected.sizeUs))} · {convertSize(selected.sizeUs, 'CM')} cm
                </span>
                <span className={cn(selected.availableQuantity <= 2 ? 'font-medium text-accent' : 'text-ok')}>
                  {selected.availableQuantity <= 2 ? `Only ${selected.availableQuantity} left` : `${selected.availableQuantity} in stock`}
                </span>
              </div>
            ) : (
              <span className="text-subtle">{allSoldOut ? 'Every size is sold out right now.' : 'Choose a size to see its exact price and stock.'}</span>
            )}
          </div>

          <div className="mt-4 flex gap-2">
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              disabled={!selected || allSoldOut}
              loading={add.isPending}
              onClick={() =>
                selected &&
                add.mutate(
                  { variantId: selected.id },
                  {
                    onSuccess: () => {
                      stockConflicts.clear([selected.id]);
                      open('cart');
                    },
                    // Lost a race for this size: reload live stock so the grid shows what is left.
                    onError: async (e) => {
                      if (!isStockConflict(e)) return;
                      await refreshStockAfterConflict(qc, stockProblemsOf(e, selected.id), [p.slug]);
                      const fresh = qc.getQueryData<ProductDetail>(qk.product(p.slug));
                      if (!fresh?.variants.find((v) => v.id === selected.id)?.inStock) setSelectedId(null);
                    },
                  },
                )
              }
            >
              {allSoldOut ? 'Sold out' : selected ? `Add to cart · ${formatPrice(selected.priceCents)}` : 'Select a size'}
            </Button>
            <Button variant="outline" size="lg" onClick={() => wishlist.toggle(summary)} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save'}>
              <Bookmark size={18} strokeWidth={1.5} className={cn(saved && 'fill-current')} />
            </Button>
          </div>
          {add.isError ? (
            <p className="mt-2 text-sm text-accent" role="alert">
              {errorMessage(add.error)}
            </p>
          ) : null}

          <ul className="mt-6 grid grid-cols-3 border border-line bg-surface text-center text-[11px] leading-tight">
            <li className="flex flex-col items-center gap-1.5 p-3">
              <ShieldCheck size={18} strokeWidth={1.5} />
              Verified authentic
            </li>
            <li className="flex flex-col items-center gap-1.5 border-x border-line p-3">
              <Truck size={18} strokeWidth={1.5} />
              Free over {formatPrice(config.freeShippingThresholdCents)}
            </li>
            <li className="flex flex-col items-center gap-1.5 p-3">
              <RotateCcw size={18} strokeWidth={1.5} />
              30-day returns
            </li>
          </ul>

          <div className="mt-8 border-t border-line">
            <Accordion title="Details & SKU" defaultOpen>
              <p className="text-ink">{p.description}</p>
              <dl className="mt-4 grid grid-cols-[120px_1fr] gap-y-2 font-mono text-xs">
                <dt className="text-subtle">SKU</dt>
                <dd className="text-ink">{p.sku}</dd>
                <dt className="text-subtle">Brand</dt>
                <dd className="text-ink">{p.brand}</dd>
                <dt className="text-subtle">Silhouette</dt>
                <dd className="text-ink">{p.silhouette}</dd>
                <dt className="text-subtle">Colorway</dt>
                <dd className="text-ink">{p.colorway}</dd>
                <dt className="text-subtle">Release date</dt>
                <dd className="text-ink">{formatDate(p.releaseDate)}</dd>
                <dt className="text-subtle">Retail price</dt>
                <dd className="text-ink">{formatPrice(p.basePriceCents)}</dd>
                <dt className="text-subtle">Sizes stocked</dt>
                <dd className="text-ink">
                  {summary.availableSizes.length} of {p.variants.length}
                </dd>
              </dl>
            </Accordion>
            <Accordion title="Authenticity">
              <div className="flex gap-3">
                <PackageCheck size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink" />
                <p>
                  Every pair ships to our facility first. Authenticators check the box label against the SKU, compare stitching, materials and shape against
                  retail references, and inspect the condition. If a pair fails, the order is cancelled and refunded in full.
                </p>
              </div>
            </Accordion>
            <Accordion title="Shipping & returns">
              <p>
                Free standard shipping on orders over {formatPrice(config.freeShippingThresholdCents)}, otherwise {formatPrice(config.flatShippingCents)}. Pairs
                ship within 2 business days of passing authentication, with tracking.
              </p>
              <p className="mt-2">Unworn pairs in their original condition can be returned within 30 days of delivery.</p>
            </Accordion>
          </div>
        </div>
      </div>

      <ProductRails current={summary} />
    </div>
  );
}

/** Mirrors the real layout's boxes so nothing jumps when data arrives. */
function ProductSkeleton() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6" aria-busy="true" aria-label="Loading product">
      <div className="py-4">
        <Skeleton className="h-[16.5px] w-56" />
      </div>
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col-reverse gap-3 lg:col-span-7 lg:flex-row">
          <div className="flex gap-2 lg:w-20 lg:flex-col">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="aspect-[4/3] w-20" />
            ))}
          </div>
          <Skeleton className="aspect-[4/3] flex-1" />
        </div>
        <div className="lg:col-span-5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-2 h-[74px] w-full" />
          <Skeleton className="mt-2 h-5 w-2/3" />
          <Skeleton className="mt-3 h-5 w-64" />
          <Skeleton className="mt-6 h-[78px] w-full" />
          <div className="mt-6 grid grid-cols-4 gap-1.5 sm:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
          <Skeleton className="mt-4 h-11 w-full" />
          <Skeleton className="mt-4 h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
