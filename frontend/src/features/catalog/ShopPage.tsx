import { ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { SelectField } from '@/components/ui/Field';
import { activeFilterCount, colorwayGroups, conditionLabels, PAGE_SIZE, sortLabels, type CatalogFilters } from '@/lib/catalog';
import { cn } from '@/lib/cn';
import { colorFamilies } from '@/lib/colors';
import { useCatalog, useCatalogIndex } from '@/lib/queries';
import { fmtSize } from '@/lib/sizes';
import { useStoredState } from '@/lib/storage';
import type { ProductSort } from '@/lib/types';
import { FilterSidebar } from './FilterSidebar';
import { ProductCard, ProductCardSkeleton } from './ProductCard';
import { useCatalogFilters } from './useCatalogFilters';

function pageTitle(f: CatalogFilters) {
  if (f.q) return `Results for “${f.q}”`;
  if (f.underRetail) return 'Under Retail';
  if (f.category === 'running') return 'Running';
  if (f.silhouettes.length === 1) return f.silhouettes[0]!;
  if (f.brands.length === 1) return f.brands[0]!;
  if (f.sort === 'release_date') return 'New Releases';
  return 'All Sneakers';
}

type Chip = { key: string; label: string; remove: Partial<CatalogFilters> };

function useChips(f: CatalogFilters): Chip[] {
  return useMemo(() => {
    const chips: Chip[] = [];
    if (f.underRetail) chips.push({ key: 'deal', label: 'Under retail', remove: { underRetail: false } });
    if (f.category) chips.push({ key: 'cat', label: 'Running', remove: { category: undefined } });
    f.brands.forEach((b) => chips.push({ key: `b:${b}`, label: b, remove: { brands: f.brands.filter((x) => x !== b) } }));
    f.silhouettes.forEach((s) => chips.push({ key: `s:${s}`, label: s, remove: { silhouettes: f.silhouettes.filter((x) => x !== s) } }));
    f.sizes.forEach((s) => chips.push({ key: `z:${s}`, label: `US ${fmtSize(s)}`, remove: { sizes: f.sizes.filter((x) => x !== s) } }));
    f.conditions.forEach((c) => chips.push({ key: `c:${c}`, label: conditionLabels[c], remove: { conditions: f.conditions.filter((x) => x !== c) } }));
    f.colors.forEach((c) => chips.push({ key: `k:${c}`, label: colorFamilies.find((x) => x.id === c)?.label ?? c, remove: { colors: f.colors.filter((x) => x !== c) } }));
    if (f.minPrice !== undefined || f.maxPrice !== undefined) {
      const label = f.minPrice !== undefined && f.maxPrice !== undefined ? `$${f.minPrice}–$${f.maxPrice}` : f.minPrice !== undefined ? `$${f.minPrice}+` : `Under $${f.maxPrice}`;
      chips.push({ key: 'price', label, remove: { minPrice: undefined, maxPrice: undefined } });
    }
    return chips;
  }, [f]);
}

export function ShopPage() {
  const { filters, update, clearAll } = useCatalogFilters();
  const catalog = useCatalog(filters);
  const index = useCatalogIndex();
  const [sidebarOpen, setSidebarOpen] = useStoredState('shop:sidebar', true);
  const [mobileFilters, setMobileFilters] = useState(false);
  const chips = useChips(filters);
  const count = activeFilterCount(filters);
  const groups = useMemo(() => colorwayGroups(index.data ?? []), [index.data]);
  const data = catalog.data;
  const sortValue = filters.sort ?? (filters.q ? 'relevance' : 'newest');

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-10 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line py-6 md:py-8">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Shop</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tightest md:text-4xl">{pageTitle(filters)}</h1>
        </div>
        <p className="font-mono text-xs text-muted" aria-live="polite">
          {data ? `${data.total} ${data.total === 1 ? 'result' : 'results'}` : ' '}
        </p>
      </div>

      <div className="sticky top-[var(--header-h,64px)] z-20 -mx-4 flex h-14 items-center gap-3 border-b border-line bg-paper px-4 md:-mx-6 md:px-6">
        <button type="button" onClick={() => setSidebarOpen(!sidebarOpen)} className="hidden h-9 items-center gap-2 border border-line bg-surface px-3 text-xs font-semibold hover:border-ink lg:flex" aria-expanded={sidebarOpen}>
          {sidebarOpen ? <PanelLeftClose size={15} strokeWidth={1.5} /> : <PanelLeftOpen size={15} strokeWidth={1.5} />}
          {sidebarOpen ? 'Hide filters' : 'Show filters'}
          {count ? <span className="font-mono text-accent">{count}</span> : null}
        </button>
        <button type="button" onClick={() => setMobileFilters(true)} className="flex h-9 items-center gap-2 border border-line bg-surface px-3 text-xs font-semibold hover:border-ink lg:hidden">
          <SlidersHorizontal size={15} strokeWidth={1.5} /> Filters {count ? <span className="font-mono text-accent">{count}</span> : null}
        </button>

        <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-x-auto md:flex">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={() => update(c.remove)} className="flex h-7 shrink-0 items-center gap-1.5 border border-ink bg-surface pl-2.5 pr-1.5 text-xs font-medium hover:bg-ink hover:text-white" aria-label={`Remove filter ${c.label}`}>
              {c.label}
              <X size={12} />
            </button>
          ))}
          {chips.length > 1 ? (
            <button type="button" onClick={clearAll} className="shrink-0 px-2 text-xs font-semibold underline underline-offset-2">
              Clear all
            </button>
          ) : null}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <label htmlFor="sort" className="hidden text-xs text-muted sm:block">
            Sort
          </label>
          <SelectField id="sort" value={sortValue} onChange={(e) => update({ sort: e.target.value as ProductSort })} className="w-48 [&_select]:h-9 [&_select]:text-xs">
            {(Object.keys(sortLabels) as ProductSort[])
              .filter((s) => s !== 'relevance' || filters.q)
              .map((s) => (
                <option key={s} value={s}>
                  {sortLabels[s]}
                </option>
              ))}
          </SelectField>
        </div>
      </div>

      {chips.length ? (
        <div className="flex gap-1.5 overflow-x-auto py-3 md:hidden">
          {chips.map((c) => (
            <button key={c.key} type="button" onClick={() => update(c.remove)} className="flex h-7 shrink-0 items-center gap-1.5 border border-ink bg-surface pl-2.5 pr-1.5 text-xs font-medium">
              {c.label}
              <X size={12} />
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex gap-8 pt-6">
        {sidebarOpen ? (
          <aside className="hidden w-64 shrink-0 lg:block" aria-label="Filters">
            <div className="sticky top-[calc(var(--header-h,64px)+80px)] max-h-[calc(100vh-var(--header-h,64px)-100px)] overflow-y-auto pr-2">
              <FilterSidebar />
            </div>
          </aside>
        ) : null}

        <section className="min-w-0 flex-1" aria-label="Products" aria-busy={catalog.isFetching}>
          {catalog.isError ? (
            <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} title="Could not load sneakers" />
          ) : !data ? (
            <Grid wide={!sidebarOpen}>
              {Array.from({ length: 12 }, (_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </Grid>
          ) : data.items.length === 0 ? (
            <EmptyState
              title="No sneakers match these filters"
              body={count ? 'Try removing a filter or two. Size and silhouette filters narrow results fastest.' : filters.q ? `Nothing matched “${filters.q}”. Check the spelling or try a model name.` : 'The catalog is empty right now.'}
              action={
                count || filters.q ? (
                  <div className="flex gap-2">
                    {count ? <Button onClick={clearAll}>Clear all filters</Button> : null}
                    {filters.q ? (
                      <Button variant="outline" onClick={() => update({ q: '' })}>
                        Clear search
                      </Button>
                    ) : null}
                  </div>
                ) : null
              }
            />
          ) : (
            <>
              <Grid wide={!sidebarOpen} dim={catalog.isPlaceholderData}>
                {data.items.map((p, i) => (
                  <ProductCard key={p.id} product={p} colorways={groups.get(`${p.brand}|${p.silhouette}`)} priority={i < 4} />
                ))}
              </Grid>
              {data.totalPages > 1 ? (
                <nav className="mt-10 flex items-center justify-between border-t border-line pt-6" aria-label="Pagination">
                  <Button variant="outline" size="sm" disabled={filters.page <= 1} onClick={() => update({ page: filters.page - 1 })}>
                    <ChevronLeft size={14} /> Previous
                  </Button>
                  <span className="font-mono text-xs text-muted">
                    {(filters.page - 1) * PAGE_SIZE + 1}–{Math.min(filters.page * PAGE_SIZE, data.total)} of {data.total}
                  </span>
                  <Button variant="outline" size="sm" disabled={filters.page >= data.totalPages} onClick={() => update({ page: filters.page + 1 })}>
                    Next <ChevronRight size={14} />
                  </Button>
                </nav>
              ) : null}
            </>
          )}
        </section>
      </div>

      <Drawer
        open={mobileFilters}
        onClose={() => setMobileFilters(false)}
        title="Filters"
        side="left"
        footer={
          <div className="flex gap-2">
            <Button variant="outline" onClick={clearAll} className="flex-1">
              Clear
            </Button>
            <Button onClick={() => setMobileFilters(false)} className="flex-1">
              Show {data?.total ?? ''} results
            </Button>
          </div>
        }
      >
        <div className="px-5">
          <FilterSidebar />
        </div>
      </Drawer>
    </div>
  );
}

function Grid({ children, wide, dim }: { children: React.ReactNode; wide?: boolean; dim?: boolean }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 transition-opacity md:grid-cols-3 md:gap-4', wide ? 'xl:grid-cols-4' : 'xl:grid-cols-3 2xl:grid-cols-4', dim && 'opacity-60')}>{children}</div>
  );
}
