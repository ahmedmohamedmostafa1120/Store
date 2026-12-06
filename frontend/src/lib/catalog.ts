/**
 * Catalog filter model, URL (de)serialisation and the split between filters the backend
 * supports (q, brands, sizes, price, sort) and filters applied in the browser (silhouette,
 * condition, colorway, running category, under-retail), which the API has no fields for.
 */
import { api } from './api';
import { colorFamiliesOf } from './colors';
import type { Condition, ProductList, ProductSort, ProductSummary } from './types';
import { productSorts } from './types';

export type CatalogFilters = {
  q: string;
  brands: string[];
  silhouettes: string[];
  sizes: number[];
  conditions: Condition[];
  colors: string[];
  /** Whole dollars, as typed by the user. */
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSort;
  page: number;
  category?: 'running';
  underRetail: boolean;
};

export const PAGE_SIZE = 24;

export const conditionLabels: Record<Condition, string> = {
  new: 'New / Deadstock',
  'new-no-box': 'New (No Box)',
  used: 'Used',
};

export const sortLabels: Record<ProductSort, string> = {
  relevance: 'Relevance',
  newest: 'Newest listed',
  release_date: 'Release date',
  price_asc: 'Price: low to high',
  price_desc: 'Price: high to low',
  title: 'Name A–Z',
};

const RUNNING = /air max|9060|990|kayano|gel-|pegasus|vomero|350|runner/i;
export const isRunning = (silhouette: string) => RUNNING.test(silhouette);

const list = (sp: URLSearchParams, key: string) =>
  sp
    .getAll(key)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);

const num = (v: string | null) => {
  if (v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export function parseFilters(sp: URLSearchParams): CatalogFilters {
  const sort = sp.get('sort');
  return {
    q: sp.get('q')?.trim() ?? '',
    brands: list(sp, 'brand'),
    silhouettes: list(sp, 'silhouette'),
    sizes: list(sp, 'size')
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0 && Number.isInteger(n * 2)),
    conditions: list(sp, 'condition').filter((c): c is Condition => c in conditionLabels),
    colors: list(sp, 'color'),
    minPrice: num(sp.get('min')),
    maxPrice: num(sp.get('max')),
    sort: productSorts.includes(sort as ProductSort) ? (sort as ProductSort) : undefined,
    page: Math.max(1, Math.floor(num(sp.get('page')) ?? 1)),
    category: sp.get('category') === 'running' ? 'running' : undefined,
    underRetail: sp.get('deal') === 'under-retail',
  };
}

export function serializeFilters(f: Partial<CatalogFilters>): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  if (f.category) sp.set('category', f.category);
  if (f.underRetail) sp.set('deal', 'under-retail');
  if (f.brands?.length) sp.set('brand', f.brands.join(','));
  if (f.silhouettes?.length) sp.set('silhouette', f.silhouettes.join(','));
  if (f.sizes?.length) sp.set('size', [...f.sizes].sort((a, b) => a - b).join(','));
  if (f.conditions?.length) sp.set('condition', f.conditions.join(','));
  if (f.colors?.length) sp.set('color', f.colors.join(','));
  if (f.minPrice !== undefined) sp.set('min', String(f.minPrice));
  if (f.maxPrice !== undefined) sp.set('max', String(f.maxPrice));
  if (f.sort) sp.set('sort', f.sort);
  if (f.page && f.page > 1) sp.set('page', String(f.page));
  return sp;
}

export function hasClientFilters(f: CatalogFilters) {
  return Boolean(f.silhouettes.length || f.conditions.length || f.colors.length || f.category || f.underRetail);
}

export function activeFilterCount(f: CatalogFilters) {
  return (
    f.brands.length +
    f.silhouettes.length +
    f.sizes.length +
    f.conditions.length +
    f.colors.length +
    (f.minPrice !== undefined || f.maxPrice !== undefined ? 1 : 0) +
    (f.category ? 1 : 0) +
    (f.underRetail ? 1 : 0)
  );
}

export function matchesClientFilters(p: ProductSummary, f: CatalogFilters) {
  if (f.silhouettes.length && !f.silhouettes.some((s) => s.toLowerCase() === p.silhouette.toLowerCase())) return false;
  if (f.conditions.length && !f.conditions.includes(p.condition ?? 'new')) return false;
  if (f.colors.length && !colorFamiliesOf(p.colorway).some((c) => f.colors.includes(c))) return false;
  if (f.category === 'running' && !isRunning(p.silhouette)) return false;
  if (f.underRetail && !(p.inStock && p.fromPriceCents < p.basePriceCents)) return false;
  return true;
}

function serverQuery(f: CatalogFilters) {
  // The backend validates minPrice <= maxPrice; swap rather than fail.
  let min = f.minPrice !== undefined ? Math.round(f.minPrice * 100) : undefined;
  let max = f.maxPrice !== undefined ? Math.round(f.maxPrice * 100) : undefined;
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
  return { q: f.q || undefined, brands: f.brands, sizes: f.sizes, minPrice: min, maxPrice: max, sort: f.sort };
}

/** Every product matching the server-side filters, following pagination (capped). */
export async function fetchAll(query: Parameters<typeof api.listProducts>[0] = {}, maxPages = 10): Promise<ProductSummary[]> {
  const first = await api.listProducts({ ...query, page: 1, pageSize: 100 });
  const pages = Math.min(first.totalPages, maxPages);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => api.listProducts({ ...query, page: i + 2, pageSize: 100 })));
  return [first, ...rest].flatMap((p) => p.items);
}

export async function fetchCatalog(f: CatalogFilters): Promise<ProductList> {
  const q = serverQuery(f);
  if (!hasClientFilters(f)) return api.listProducts({ ...q, page: f.page, pageSize: PAGE_SIZE });
  const rows = (await fetchAll(q)).filter((p) => matchesClientFilters(p, f));
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  return { items: rows.slice((f.page - 1) * PAGE_SIZE, f.page * PAGE_SIZE), page: f.page, pageSize: PAGE_SIZE, total: rows.length, totalPages };
}

/** Group products that share a silhouette, used for colorway switching on grid cards. */
export function colorwayGroups(products: ProductSummary[]) {
  const groups = new Map<string, ProductSummary[]>();
  for (const p of products) {
    const key = `${p.brand}|${p.silhouette}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return groups;
}
