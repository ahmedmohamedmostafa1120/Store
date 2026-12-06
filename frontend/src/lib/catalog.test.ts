import { describe, expect, it } from 'vitest';
import { matchesClientFilters, parseFilters, serializeFilters } from './catalog';
import type { ProductSummary } from './types';

const base: ProductSummary = {
  id: '1', slug: 'x', sku: 'SKU', title: 'Nike Dunk Low "Panda"', brand: 'Nike', silhouette: 'Dunk Low', colorway: 'White/Black',
  releaseDate: '2021-03-10', basePriceCents: 11500, fromPriceCents: 10000, image: null, availableSizes: [9, 10], inStock: true,
};

describe('catalog filters', () => {
  it('round-trips through the URL', () => {
    const sp = new URLSearchParams('q=dunk&brand=Nike,Jordan&size=10,9.5&min=100&max=200&sort=price_asc&page=2&deal=under-retail&color=black&condition=used');
    const f = parseFilters(sp);
    expect(f).toMatchObject({ q: 'dunk', brands: ['Nike', 'Jordan'], sizes: [10, 9.5], minPrice: 100, maxPrice: 200, sort: 'price_asc', page: 2, underRetail: true, colors: ['black'], conditions: ['used'] });
    expect(parseFilters(serializeFilters(f))).toEqual({ ...f, sizes: [9.5, 10] });
  });

  it('drops invalid values', () => {
    const f = parseFilters(new URLSearchParams('size=9.3,abc,10&sort=bogus&page=-4&condition=mint'));
    expect(f.sizes).toEqual([10]);
    expect(f.sort).toBeUndefined();
    expect(f.page).toBe(1);
    expect(f.conditions).toEqual([]);
  });

  it('applies browser-side filters', () => {
    const f = parseFilters(new URLSearchParams('deal=under-retail&color=black'));
    expect(matchesClientFilters(base, f)).toBe(true);
    expect(matchesClientFilters({ ...base, fromPriceCents: 12000 }, f)).toBe(false);
    expect(matchesClientFilters({ ...base, colorway: 'Grey/White' }, f)).toBe(false);
    expect(matchesClientFilters(base, parseFilters(new URLSearchParams('category=running')))).toBe(false);
  });
});
