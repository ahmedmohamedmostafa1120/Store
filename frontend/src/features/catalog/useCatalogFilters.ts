import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { parseFilters, serializeFilters, type CatalogFilters } from '@/lib/catalog';

/** Filter state lives in the URL, so every view is shareable and back/forward just works. */
export function useCatalogFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params), [params]);

  const update = useCallback(
    (patch: Partial<CatalogFilters>, opts: { keepPage?: boolean } = {}) => {
      const next = { ...filters, ...patch };
      if (!opts.keepPage && !('page' in patch)) next.page = 1;
      setParams(serializeFilters(next), { replace: false, preventScrollReset: true });
    },
    [filters, setParams],
  );

  const toggleIn = useCallback(
    <K extends 'brands' | 'silhouettes' | 'conditions' | 'colors' | 'sizes'>(key: K, value: CatalogFilters[K][number]) => {
      const current = filters[key] as unknown[];
      // Brand names from links or old URLs may differ in case ("Puma" vs "PUMA").
      const same = (a: unknown) => (typeof a === 'string' && typeof value === 'string' ? a.toLowerCase() === value.toLowerCase() : a === value);
      update({ [key]: current.some(same) ? current.filter((v) => !same(v)) : [...current, value] } as Partial<CatalogFilters>);
    },
    [filters, update],
  );

  const clearAll = useCallback(() => setParams(serializeFilters({ q: filters.q, sort: filters.sort })), [filters.q, filters.sort, setParams]);

  return { filters, update, toggleIn, clearAll };
}
