import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Checkbox } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { conditionLabels, isRunning } from '@/lib/catalog';
import { cn } from '@/lib/cn';
import { colorFamilies, colorFamiliesOf } from '@/lib/colors';
import { useCatalogIndex, useFacets } from '@/lib/queries';
import { fmtSize, US_SIZE_RUN } from '@/lib/sizes';
import type { Condition } from '@/lib/types';
import { useSavedSizes } from '@/features/account/preferences';
import { useCatalogFilters } from './useCatalogFilters';

function Section({ title, count, children, defaultOpen = true }: { title: string; count?: number; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between py-3.5 text-left">
        <span className="text-xs font-bold uppercase tracking-wider">
          {title}
          {count ? <span className="ml-1.5 font-mono font-normal text-accent">{count}</span> : null}
        </span>
        {open ? <Minus size={14} strokeWidth={1.5} /> : <Plus size={14} strokeWidth={1.5} />}
      </button>
      {open ? <div className="pb-4">{children}</div> : null}
    </section>
  );
}

function PriceRange() {
  const { filters, update } = useCatalogFilters();
  const facets = useFacets();
  const [min, setMin] = useState(filters.minPrice?.toString() ?? '');
  const [max, setMax] = useState(filters.maxPrice?.toString() ?? '');
  useEffect(() => {
    setMin(filters.minPrice?.toString() ?? '');
    setMax(filters.maxPrice?.toString() ?? '');
  }, [filters.minPrice, filters.maxPrice]);

  const presets: [string, number | undefined, number | undefined][] = [
    ['Under $100', undefined, 100],
    ['$100–$150', 100, 150],
    ['$150–$200', 150, 200],
    ['$200+', 200, undefined],
  ];
  const lo = facets.data ? Math.floor(facets.data.priceRange.minCents / 100) : undefined;
  const hi = facets.data ? Math.ceil(facets.data.priceRange.maxCents / 100) : undefined;

  return (
    <div>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          update({ minPrice: min === '' ? undefined : Math.max(0, Number(min)), maxPrice: max === '' ? undefined : Math.max(0, Number(max)) });
        }}
      >
        <label className="flex h-9 flex-1 items-center border border-line bg-surface px-2 focus-within:border-ink">
          <span className="font-mono text-xs text-subtle">$</span>
          <input inputMode="numeric" type="number" min={0} aria-label="Minimum price" placeholder={lo?.toString() ?? 'Min'} value={min} onChange={(e) => setMin(e.target.value)} className="w-full bg-transparent pl-1 font-mono text-xs outline-none" />
        </label>
        <span className="text-subtle">–</span>
        <label className="flex h-9 flex-1 items-center border border-line bg-surface px-2 focus-within:border-ink">
          <span className="font-mono text-xs text-subtle">$</span>
          <input inputMode="numeric" type="number" min={0} aria-label="Maximum price" placeholder={hi?.toString() ?? 'Max'} value={max} onChange={(e) => setMax(e.target.value)} className="w-full bg-transparent pl-1 font-mono text-xs outline-none" />
        </label>
        <button type="submit" className="h-9 border border-ink px-3 text-xs font-semibold hover:bg-ink hover:text-white">
          Go
        </button>
      </form>
      <p className="mt-1.5 text-[11px] text-subtle">Filters by retail price.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map(([label, a, b]) => {
          const active = filters.minPrice === a && filters.maxPrice === b;
          return (
            <button
              key={label}
              type="button"
              onClick={() => update(active ? { minPrice: undefined, maxPrice: undefined } : { minPrice: a, maxPrice: b })}
              className={cn('h-7 border px-2 text-xs', active ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink')}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FilterSidebar() {
  const { filters, update, toggleIn } = useCatalogFilters();
  const facets = useFacets();
  const index = useCatalogIndex();
  const [savedSizes] = useSavedSizes();

  const brandsLower = useMemo(() => filters.brands.map((b) => b.toLowerCase()), [filters.brands]);
  const silhouettes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of index.data ?? []) {
      if (brandsLower.length && !brandsLower.includes(p.brand.toLowerCase())) continue;
      counts.set(p.silhouette, (counts.get(p.silhouette) ?? 0) + 1);
    }
    // Keep selected silhouettes visible even when the brand filter would hide them.
    filters.silhouettes.forEach((s) => counts.set(s, counts.get(s) ?? 0));
    return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
  }, [index.data, brandsLower, filters.silhouettes]);

  const presentColors = useMemo(() => {
    const set = new Set<string>();
    (index.data ?? []).forEach((p) => colorFamiliesOf(p.colorway).forEach((c) => set.add(c)));
    return colorFamilies.filter((c) => set.has(c.id));
  }, [index.data]);

  const runningCount = useMemo(() => (index.data ?? []).filter((p) => isRunning(p.silhouette)).length, [index.data]);
  const stockedSizes = new Set(facets.data?.sizes ?? []);
  const loadingRows = (n: number) => Array.from({ length: n }, (_, i) => <Skeleton key={i} className="my-1.5 h-4 w-full" />);

  return (
    <div className="text-sm">
      <Section title="Shortcuts">
        <Checkbox checked={filters.underRetail} onChange={(v) => update({ underRetail: v })} label={<span className="font-medium text-accent">Under retail</span>} />
        <Checkbox checked={filters.category === 'running'} onChange={(v) => update({ category: v ? 'running' : undefined })} label="Running" count={runningCount || undefined} />
      </Section>

      <Section title="Brand" count={filters.brands.length}>
        {facets.isPending
          ? loadingRows(5)
          : facets.data?.brands.map((b) => <Checkbox key={b.brand} checked={brandsLower.includes(b.brand.toLowerCase())} onChange={() => toggleIn('brands', b.brand)} label={b.brand} count={b.count} />)}
      </Section>

      <Section title="Silhouette" count={filters.silhouettes.length}>
        <div className="max-h-64 overflow-y-auto pr-1">
          {index.isPending
            ? loadingRows(6)
            : silhouettes.map(([s, n]) => <Checkbox key={s} checked={filters.silhouettes.includes(s)} onChange={() => toggleIn('silhouettes', s)} label={s} count={n} />)}
        </div>
      </Section>

      <Section title="US Size" count={filters.sizes.length}>
        <div className="grid grid-cols-5 gap-1">
          {US_SIZE_RUN.map((s) => {
            const selected = filters.sizes.includes(s);
            const available = !facets.data || stockedSizes.has(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={selected}
                disabled={!available && !selected}
                onClick={() => toggleIn('sizes', s)}
                className={cn(
                  'h-9 border font-mono text-xs transition-colors',
                  selected ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-ink',
                  !available && !selected && 'cursor-not-allowed text-line-strong line-through hover:border-line',
                )}
              >
                {fmtSize(s)}
              </button>
            );
          })}
        </div>
        {savedSizes.length ? (
          <button type="button" onClick={() => update({ sizes: savedSizes })} className="mt-2.5 text-xs font-semibold underline underline-offset-2">
            Use my sizes ({savedSizes.map(fmtSize).join(', ')})
          </button>
        ) : null}
      </Section>

      <Section title="Condition" count={filters.conditions.length}>
        {(Object.keys(conditionLabels) as Condition[]).map((c) => (
          <Checkbox key={c} checked={filters.conditions.includes(c)} onChange={() => toggleIn('conditions', c)} label={conditionLabels[c]} />
        ))}
      </Section>

      <Section title="Price" count={filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0}>
        <PriceRange />
      </Section>

      <Section title="Colorway" count={filters.colors.length}>
        <div className="grid grid-cols-6 gap-2">
          {presentColors.map((c) => {
            const selected = filters.colors.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                title={c.label}
                aria-label={c.label}
                aria-pressed={selected}
                onClick={() => toggleIn('colors', c.id)}
                className={cn('flex aspect-square items-center justify-center border p-[3px]', selected ? 'border-ink' : 'border-line hover:border-line-strong')}
              >
                <span className="block h-full w-full border border-black/10" style={{ background: c.hex }} />
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
