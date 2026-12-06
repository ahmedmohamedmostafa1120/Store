import { randomUUID } from 'node:crypto';
import { and, asc, count, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { products, productVariants, type ProductImage } from '../../db/schema.js';
import { AppError, ErrorCode, isDuplicateKeyError } from '../../shared/errors.js';
import { toSize } from '../../shared/utils/money.js';
import type { ListProductsQuery } from './products.schemas.js';
import type { z } from 'zod';
import type { addVariantBody, createProductBody, updateProductBody, updateVariantBody } from './products.schemas.js';

/** Queries shorter than this use LIKE (InnoDB ignores FULLTEXT tokens below innodb_ft_min_token_size). */
const FULLTEXT_MIN_QUERY_LENGTH = 3;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A variant counts as available when stock_quantity - reserved_quantity > 0.
 *  Written as a comparison so UNSIGNED arithmetic can never underflow. */
const variantAvailable = sql`${productVariants.stockQuantity} > ${productVariants.reservedQuantity}`;
const effectivePrice = sql<number>`COALESCE(${productVariants.priceOverrideCents}, ${products.basePriceCents})`;

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Turn free text into a safe BOOLEAN MODE query: every word required, prefix-matched. */
function toBooleanQuery(q: string): string | null {
  const words = q
    .replace(/[+\-<>()~*"@]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  return words.length ? words.map((w) => `+${w}*`).join(' ') : null;
}

function searchCondition(q: string): { where: SQL; score: SQL<number> | null } {
  const boolean = q.length >= FULLTEXT_MIN_QUERY_LENGTH ? toBooleanQuery(q) : null;
  if (boolean) {
    const match = sql`MATCH(${products.title}, ${products.brand}, ${products.sku}) AGAINST(${boolean} IN BOOLEAN MODE)`;
    return { where: match, score: sql<number>`${match}` };
  }
  const like = `%${escapeLike(q)}%`;
  return {
    where: or(
      sql`${products.title} LIKE ${like}`,
      sql`${products.brand} LIKE ${like}`,
      sql`${products.sku} LIKE ${like}`,
    )!,
    score: null,
  };
}

export async function listProducts(query: ListProductsQuery) {
  const conds: SQL[] = [eq(products.isActive, true)];
  if (query.brands?.length) conds.push(inArray(products.brand, query.brands));
  if (query.minPrice !== undefined) conds.push(gte(products.basePriceCents, query.minPrice));
  if (query.maxPrice !== undefined) conds.push(lte(products.basePriceCents, query.maxPrice));

  let score: SQL<number> | null = null;
  if (query.q) {
    const s = searchCondition(query.q);
    conds.push(s.where);
    score = s.score;
  }

  // Size / stock filtering: INNER JOIN on variants that have sellable stock.
  const joinVariants = Boolean(query.sizes?.length) || query.inStock === true;
  const joinOn = and(
    eq(productVariants.productId, products.id),
    variantAvailable,
    query.sizes?.length ? inArray(productVariants.sizeUs, query.sizes.map((n) => n.toFixed(1))) : undefined,
  );
  const where = and(...conds);

  const sort = query.sort ?? (query.q ? 'relevance' : 'newest');
  const orderBy: SQL[] = (() => {
    switch (sort) {
      case 'relevance':
        return score ? [desc(score), desc(products.releaseDate)] : [desc(products.releaseDate)];
      case 'price_asc':
        return [asc(products.basePriceCents), asc(products.title)];
      case 'price_desc':
        return [desc(products.basePriceCents), asc(products.title)];
      case 'title':
        return [asc(products.title)];
      case 'release_date':
        return [desc(products.releaseDate), asc(products.title)];
      case 'newest':
      default:
        return [desc(products.createdAt), desc(products.releaseDate)];
    }
  })();
  orderBy.push(asc(products.id)); // deterministic pagination

  const base = db
    .select({ id: products.id })
    .from(products)
    .$dynamic();
  const pageQuery = (joinVariants ? base.innerJoin(productVariants, joinOn) : base)
    .where(where)
    .groupBy(products.id)
    .orderBy(...orderBy)
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  const countBase = db.select({ total: sql<number>`COUNT(DISTINCT ${products.id})`.mapWith(Number) }).from(products).$dynamic();
  const countQuery = (joinVariants ? countBase.innerJoin(productVariants, joinOn) : countBase).where(where);

  const [idRows, [countRow]] = await Promise.all([pageQuery, countQuery]);
  const total = countRow?.total ?? 0;
  const ids = idRows.map((r) => r.id);

  const items = ids.length ? await loadSummaries(ids) : [];
  return {
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.ceil(total / query.pageSize),
  };
}

/** Load summary cards for the given ids, preserving their order. */
async function loadSummaries(ids: string[]) {
  const [rows, variants] = await Promise.all([
    db.select().from(products).where(inArray(products.id, ids)),
    db
      .select({
        productId: productVariants.productId,
        sizeUs: productVariants.sizeUs,
        stock: productVariants.stockQuantity,
        reserved: productVariants.reservedQuantity,
        price: effectivePrice.mapWith(Number),
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(inArray(productVariants.productId, ids))
      .orderBy(asc(productVariants.sizeUs)),
  ]);

  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const p = byId.get(id);
    if (!p) return [];
    const available = variants.filter((v) => v.productId === id && v.stock > v.reserved);
    const images = p.imagesJson as ProductImage[];
    return [
      {
        id: p.id,
        slug: p.slug,
        sku: p.sku,
        title: p.title,
        brand: p.brand,
        silhouette: p.silhouette,
        colorway: p.colorway,
        releaseDate: p.releaseDate,
        basePriceCents: p.basePriceCents,
        fromPriceCents: available.length ? Math.min(...available.map((v) => v.price)) : p.basePriceCents,
        image: images[0] ?? null,
        availableSizes: available.map((v) => toSize(v.sizeUs)),
        inStock: available.length > 0,
      },
    ];
  });
}

export async function getProduct(idOrSlug: string, opts: { includeInactive?: boolean } = {}) {
  const [p] = await db
    .select()
    .from(products)
    .where(UUID_RE.test(idOrSlug) ? eq(products.id, idOrSlug) : eq(products.slug, idOrSlug.toLowerCase()))
    .limit(1);
  if (!p || (!p.isActive && !opts.includeInactive)) throw AppError.notFound('Product');

  const variants = await db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, p.id))
    .orderBy(asc(productVariants.sizeUs));

  return {
    id: p.id,
    slug: p.slug,
    sku: p.sku,
    title: p.title,
    brand: p.brand,
    silhouette: p.silhouette,
    description: p.description,
    colorway: p.colorway,
    releaseDate: p.releaseDate,
    basePriceCents: p.basePriceCents,
    images: p.imagesJson as ProductImage[],
    isActive: p.isActive,
    createdAt: p.createdAt.toISOString(),
    variants: variants.map((v) => {
      const available = Math.max(0, v.stockQuantity - v.reservedQuantity);
      return {
        id: v.id,
        sizeUs: toSize(v.sizeUs),
        sizeEu: toSize(v.sizeEu),
        priceCents: v.priceOverrideCents ?? p.basePriceCents,
        availableQuantity: available,
        inStock: available > 0,
      };
    }),
  };
}

/** Facet data for the catalog sidebar. */
export async function getFilters() {
  const [brandRows, sizeRows, [range]] = await Promise.all([
    db
      .select({ brand: products.brand, count: count() })
      .from(products)
      .where(eq(products.isActive, true))
      .groupBy(products.brand)
      .orderBy(asc(products.brand)),
    db
      .selectDistinct({ sizeUs: productVariants.sizeUs })
      .from(productVariants)
      .innerJoin(products, and(eq(products.id, productVariants.productId), eq(products.isActive, true)))
      .where(variantAvailable)
      .orderBy(asc(productVariants.sizeUs)),
    db
      .select({
        min: sql<number>`COALESCE(MIN(${products.basePriceCents}), 0)`.mapWith(Number),
        max: sql<number>`COALESCE(MAX(${products.basePriceCents}), 0)`.mapWith(Number),
      })
      .from(products)
      .where(eq(products.isActive, true)),
  ]);
  return {
    brands: brandRows,
    sizes: sizeRows.map((r) => toSize(r.sizeUs)),
    priceRange: { minCents: range?.min ?? 0, maxCents: range?.max ?? 0 },
  };
}

// ---------------------------------------------------------------------------
// Admin writes. Callers must invalidate the catalog cache afterwards.
// ---------------------------------------------------------------------------
function mapWriteError(err: unknown): never {
  if (isDuplicateKeyError(err, 'products_slug_unique')) throw AppError.conflict('Slug already in use');
  if (isDuplicateKeyError(err, 'products_sku_unique')) throw AppError.conflict('SKU already in use');
  if (isDuplicateKeyError(err, 'product_variants_product_size_unique')) throw AppError.conflict('That size already exists for this product');
  const msg = String((err as { cause?: { sqlMessage?: string } })?.cause?.sqlMessage ?? (err as Error)?.message ?? '');
  if (msg.includes('product_variants_reserved_lte_stock')) {
    throw AppError.conflict('Stock cannot be set below the quantity currently reserved by pending orders', ErrorCode.CONFLICT);
  }
  throw err;
}

export async function createProduct(input: z.infer<typeof createProductBody>) {
  const id = randomUUID();
  try {
    await db.transaction(async (tx) => {
      const { variants, images, ...fields } = input;
      await tx.insert(products).values({ id, ...fields, imagesJson: images });
      if (variants.length) {
        await tx.insert(productVariants).values(
          variants.map((v) => ({
            productId: id,
            sizeUs: v.sizeUs.toFixed(1),
            sizeEu: v.sizeEu.toFixed(1),
            stockQuantity: v.stockQuantity,
            priceOverrideCents: v.priceOverrideCents ?? null,
          })),
        );
      }
    });
  } catch (err) {
    mapWriteError(err);
  }
  return getProduct(id, { includeInactive: true });
}

export async function updateProduct(id: string, input: z.infer<typeof updateProductBody>) {
  const { images, ...fields } = input;
  try {
    const [res] = await db
      .update(products)
      .set({ ...fields, ...(images ? { imagesJson: images } : {}) })
      .where(eq(products.id, id));
    if (res.affectedRows === 0) throw AppError.notFound('Product');
  } catch (err) {
    if (err instanceof AppError) throw err;
    mapWriteError(err);
  }
  return getProduct(id, { includeInactive: true });
}

export async function addVariant(productId: string, input: z.infer<typeof addVariantBody>) {
  const [p] = await db.select({ id: products.id }).from(products).where(eq(products.id, productId)).limit(1);
  if (!p) throw AppError.notFound('Product');
  try {
    await db.insert(productVariants).values({
      productId,
      sizeUs: input.sizeUs.toFixed(1),
      sizeEu: input.sizeEu.toFixed(1),
      stockQuantity: input.stockQuantity,
      priceOverrideCents: input.priceOverrideCents ?? null,
    });
  } catch (err) {
    mapWriteError(err);
  }
  return getProduct(productId, { includeInactive: true });
}

export async function updateVariant(productId: string, variantId: string, input: z.infer<typeof updateVariantBody>) {
  try {
    const [res] = await db
      .update(productVariants)
      .set({
        ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
        ...(input.priceOverrideCents !== undefined ? { priceOverrideCents: input.priceOverrideCents } : {}),
        ...(input.sizeEu !== undefined ? { sizeEu: input.sizeEu.toFixed(1) } : {}),
      })
      .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, productId)));
    if (res.affectedRows === 0) throw AppError.notFound('Variant');
  } catch (err) {
    if (err instanceof AppError) throw err;
    mapWriteError(err);
  }
  return getProduct(productId, { includeInactive: true });
}
