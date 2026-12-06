import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Clock, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Kbd } from '@/components/ui/Kbd';
import { Price } from '@/components/ui/Price';
import { cn } from '@/lib/cn';
import { productQuery, useCatalogIndex, useSearch } from '@/lib/queries';
import { resolveImage } from '@/lib/sneaker-art';
import { useStoredState } from '@/lib/storage';

type Option = { key: string; kind: 'product' | 'silhouette' | 'recent' | 'all'; label: string; href: string };

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Predictive search: debounced API search, silhouette suggestions, recent searches, `/` to focus. */
export function SearchBar({ autoFocus, onNavigate }: { autoFocus?: boolean; onNavigate?: () => void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useStoredState<string[]>('search:recent', []);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const listId = useId();

  const q = useDebounced(text.trim(), 120);
  const search = useSearch(q);
  const index = useCatalogIndex();

  // Close on route change.
  useEffect(() => setOpen(false), [location.pathname, location.search]);

  // `/` focuses search from anywhere except inputs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/input|textarea|select/i.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const silhouettes = useMemo(() => {
    if (q.length < 2 || !index.data) return [];
    const needle = q.toLowerCase();
    return [...new Set(index.data.map((p) => p.silhouette))].filter((s) => s.toLowerCase().includes(needle)).slice(0, 3);
  }, [q, index.data]);

  const products = q.length >= 2 ? (search.data?.items ?? []) : [];

  const options: Option[] = useMemo(() => {
    if (q.length < 2) return recent.map((r) => ({ key: `r:${r}`, kind: 'recent' as const, label: r, href: `/shop?q=${encodeURIComponent(r)}` }));
    return [
      ...silhouettes.map((s) => ({ key: `s:${s}`, kind: 'silhouette' as const, label: s, href: `/shop?silhouette=${encodeURIComponent(s)}` })),
      ...products.map((p) => ({ key: `p:${p.id}`, kind: 'product' as const, label: p.title, href: `/product/${p.slug}` })),
      { key: 'all', kind: 'all' as const, label: `See all results for “${q}”`, href: `/shop?q=${encodeURIComponent(q)}` },
    ];
  }, [q, recent, silhouettes, products]);

  useEffect(() => setActive(-1), [q]);

  const go = (opt: Option | undefined) => {
    const term = text.trim();
    if (term.length >= 2) setRecent((prev) => [term, ...prev.filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 5));
    const href = opt?.href ?? (term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
    setOpen(false);
    inputRef.current?.blur();
    navigate(href);
    onNavigate?.();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Enter with nothing highlighted searches the typed text.
      go(open && active >= 0 ? options[active] : undefined);
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const showPanel = open && (options.length > 0 || (q.length >= 2 && search.isFetching));
  const productByKey = new Map(products.map((p) => [`p:${p.id}`, p]));

  return (
    <div ref={boxRef} className="relative w-full">
      <div className={cn('flex h-10 items-center border bg-surface transition-colors', open ? 'border-ink' : 'border-line hover:border-line-strong')}>
        <Search size={16} strokeWidth={1.75} className="ml-3 shrink-0 text-muted" aria-hidden />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && options[active] ? `${listId}-${active}` : undefined}
          aria-label="Search sneakers"
          placeholder="Search by model, colorway or SKU"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button type="button" aria-label="Clear search" onClick={() => setText('')} className="mr-1 p-1.5 text-muted hover:text-ink">
            <X size={14} />
          </button>
        ) : (
          <Kbd className="mr-2.5 hidden sm:inline-flex">/</Kbd>
        )}
      </div>

      {showPanel ? (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 border border-ink bg-surface">
          {q.length < 2 ? <p className="px-4 pb-1 pt-3 font-mono text-[11px] uppercase tracking-wider text-subtle">Recent searches</p> : null}
          <ul id={listId} role="listbox" aria-label="Search suggestions" className="max-h-[70vh] overflow-y-auto py-1">
            {options.map((opt, i) => {
              const p = productByKey.get(opt.key);
              const img = p ? resolveImage(p.image, p) : null;
              return (
                <li
                  key={opt.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => {
                    setActive(i);
                    if (p) qc.prefetchQuery(productQuery(p.slug));
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    go(opt);
                  }}
                  className={cn('flex cursor-pointer items-center gap-3 px-4 py-2', i === active && 'bg-studio')}
                >
                  {p && img ? (
                    <>
                      <img src={img.src} alt="" className="h-12 w-16 shrink-0 border border-line bg-studio object-contain" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.title}</span>
                        <span className="block truncate font-mono text-[11px] text-subtle">
                          {p.sku} · {p.colorway}
                        </span>
                      </span>
                      <Price cents={p.fromPriceCents} retailCents={p.basePriceCents} size="sm" showTag={false} />
                    </>
                  ) : (
                    <>
                      {opt.kind === 'recent' ? <Clock size={14} className="text-subtle" /> : opt.kind === 'silhouette' ? <span className="font-mono text-[10px] uppercase text-subtle">Model</span> : <Search size={14} className="text-subtle" />}
                      <span className={cn('flex-1 truncate text-sm', opt.kind === 'all' && 'font-semibold')}>{opt.label}</span>
                      <ArrowUpRight size={14} className="text-subtle" />
                    </>
                  )}
                </li>
              );
            })}
            {q.length >= 2 && search.isFetching && products.length === 0 ? <li className="px-4 py-3 font-mono text-xs text-subtle">Searching…</li> : null}
            {q.length >= 2 && !search.isFetching && search.isSuccess && products.length === 0 ? <li className="px-4 py-3 text-sm text-muted">No sneakers match “{q}”.</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
