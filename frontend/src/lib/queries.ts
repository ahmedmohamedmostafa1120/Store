import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { api, getApiMode } from './api';
import { fetchAll, fetchCatalog, type CatalogFilters } from './catalog';

export const qk = {
  mode: ['api-mode'] as const,
  catalogIndex: ['products', 'index'] as const,
  facets: ['products', 'facets'] as const,
  catalog: (f: CatalogFilters) => ['products', 'list', f] as const,
  search: (q: string) => ['products', 'search', q] as const,
  product: (slug: string) => ['products', 'detail', slug] as const,
  cart: ['cart'] as const,
  session: ['session'] as const,
  orders: ['orders'] as const,
};

export const useApiMode = () => useQuery({ queryKey: qk.mode, queryFn: getApiMode, staleTime: Infinity });

/**
 * Every product (small catalog: up to 1,000). Feeds silhouette and colorway facets,
 * colorway switching on cards and the "similar silhouettes" rail.
 */
export const catalogIndexQuery = queryOptions({ queryKey: qk.catalogIndex, queryFn: () => fetchAll(), staleTime: 5 * 60_000 });
export const useCatalogIndex = () => useQuery(catalogIndexQuery);

export const useFacets = () => useQuery({ queryKey: qk.facets, queryFn: () => api.getFilters(), staleTime: 5 * 60_000 });

export const useCatalog = (f: CatalogFilters) =>
  useQuery({ queryKey: qk.catalog(f), queryFn: () => fetchCatalog(f), placeholderData: keepPreviousData, staleTime: 30_000 });

export const productQuery = (slug: string) =>
  queryOptions({ queryKey: qk.product(slug), queryFn: () => api.getProduct(slug), staleTime: 30_000 });
export const useProduct = (slug: string) => useQuery(productQuery(slug));

export const useSearch = (q: string) =>
  useQuery({
    queryKey: qk.search(q),
    queryFn: () => api.listProducts({ q, pageSize: 6, sort: 'relevance' }),
    enabled: q.trim().length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
