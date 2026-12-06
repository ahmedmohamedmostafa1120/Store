import { z } from 'zod';

/** Accept `?brands=Nike,Jordan`, `?brands=Nike&brands=Jordan`, or a mix. */
const csv = <T extends z.ZodType>(item: T, max = 20) =>
  z.preprocess(
    (v) => {
      if (v === undefined || v === '') return undefined;
      const parts = (Array.isArray(v) ? v : [v]).flatMap((s) => String(s).split(','));
      const cleaned = parts.map((s) => s.trim()).filter(Boolean);
      return cleaned.length ? cleaned : undefined;
    },
    z.array(item).max(max).optional(),
  );

const usSize = z.coerce
  .number()
  .min(1)
  .max(22)
  .refine((n) => Number.isInteger(n * 2), 'Sizes must be in half-size steps');

export const productSorts = ['relevance', 'newest', 'release_date', 'price_asc', 'price_desc', 'title'] as const;

export const listProductsQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(24),
    q: z.string().trim().min(1).max(100).optional(),
    brands: csv(z.string().min(1).max(100)),
    sizes: csv(usSize, 30).describe('US sizes with available stock, e.g. 9,9.5,10'),
    minPrice: z.coerce.number().int().min(0).optional().describe('Minimum base price in cents'),
    maxPrice: z.coerce.number().int().min(0).optional().describe('Maximum base price in cents'),
    inStock: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    sort: z.enum(productSorts).optional().describe('Defaults to relevance when q is set, otherwise newest'),
  })
  .refine((q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, {
    message: 'minPrice must be <= maxPrice',
    path: ['minPrice'],
  });
export type ListProductsQuery = z.infer<typeof listProductsQuery>;

const imageSchema = z.object({ url: z.url().max(2048), alt: z.string().max(255) });

export const productSummarySchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    sku: z.string(),
    title: z.string(),
    brand: z.string(),
    silhouette: z.string(),
    colorway: z.string(),
    releaseDate: z.string(),
    basePriceCents: z.number().int(),
    fromPriceCents: z.number().int().describe('Lowest price among in-stock sizes (or base price if sold out)'),
    image: imageSchema.nullable(),
    availableSizes: z.array(z.number()),
    inStock: z.boolean(),
  })
  .meta({ id: 'ProductSummary' });

export const productListResponse = z
  .object({
    items: z.array(productSummarySchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
    totalPages: z.number().int(),
  })
  .meta({ id: 'ProductList' });

export const variantSchema = z
  .object({
    id: z.string(),
    sizeUs: z.number(),
    sizeEu: z.number(),
    priceCents: z.number().int(),
    availableQuantity: z.number().int(),
    inStock: z.boolean(),
  })
  .meta({ id: 'ProductVariant' });

export const productDetailSchema = z
  .object({
    id: z.string(),
    slug: z.string(),
    sku: z.string(),
    title: z.string(),
    brand: z.string(),
    silhouette: z.string(),
    description: z.string(),
    colorway: z.string(),
    releaseDate: z.string(),
    basePriceCents: z.number().int(),
    images: z.array(imageSchema),
    isActive: z.boolean(),
    variants: z.array(variantSchema),
    createdAt: z.string(),
  })
  .meta({ id: 'ProductDetail' });

export const filtersResponse = z
  .object({
    brands: z.array(z.object({ brand: z.string(), count: z.number().int() })),
    sizes: z.array(z.number()),
    priceRange: z.object({ minCents: z.number().int(), maxCents: z.number().int() }),
  })
  .meta({ id: 'CatalogFilters' });

export const idOrSlugParams = z.object({
  idOrSlug: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[a-z0-9-]+$/i, 'Invalid product id or slug'),
});

// ---- admin ----
const variantInput = z.object({
  sizeUs: usSize,
  sizeEu: z.coerce.number().min(15).max(60),
  stockQuantity: z.number().int().min(0).max(100_000),
  priceOverrideCents: z.number().int().min(0).nullable().optional(),
});

export const createProductBody = z.object({
  slug: z
    .string()
    .min(3)
    .max(255)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case'),
  sku: z.string().min(3).max(64),
  title: z.string().min(1).max(255),
  brand: z.string().min(1).max(100),
  silhouette: z.string().min(1).max(100),
  description: z.string().min(1).max(10_000),
  colorway: z.string().min(1).max(100),
  releaseDate: z.iso.date(),
  basePriceCents: z.number().int().min(0).max(10_000_000),
  images: z.array(imageSchema).max(20).default([]),
  isActive: z.boolean().default(true),
  variants: z
    .array(variantInput)
    .max(40)
    .default([])
    .refine((vs) => new Set(vs.map((v) => v.sizeUs)).size === vs.length, 'Duplicate sizeUs in variants'),
});

export const updateProductBody = createProductBody
  .omit({ variants: true })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Provide at least one field');

export const addVariantBody = variantInput;

export const updateVariantBody = z
  .object({
    stockQuantity: z.number().int().min(0).max(100_000).optional(),
    priceOverrideCents: z.number().int().min(0).nullable().optional(),
    sizeEu: z.coerce.number().min(15).max(60).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Provide at least one field');

export const productIdParams = z.object({ id: z.uuid() });
export const variantParams = z.object({ id: z.uuid(), variantId: z.uuid() });
