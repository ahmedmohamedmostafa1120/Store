/**
 * Idempotent seed: 15 sneakers across multiple sizes + 1 admin account.
 * Re-running updates existing rows (matched by SKU / email) instead of duplicating them.
 */
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { invalidateCatalog } from '../shared/cache.js';
import { redis } from '../shared/redis.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { db, pool } from './client.js';
import { products, productVariants, users } from './schema.js';

type SeedProduct = {
  sku: string;
  title: string;
  brand: string;
  silhouette: string;
  colorway: string;
  releaseDate: string;
  basePriceCents: number;
  description: string;
  sizes: number[];
  /** Price override for large sizes (US 12+), common for limited releases. */
  largeSizePremiumCents?: number;
  soldOut?: boolean;
};

// Men's US -> EU conversion used by most brands.
const US_TO_EU: Record<string, number> = {
  '6': 38.5, '6.5': 39, '7': 40, '7.5': 40.5, '8': 41, '8.5': 42, '9': 42.5, '9.5': 43,
  '10': 44, '10.5': 44.5, '11': 45, '11.5': 45.5, '12': 46, '13': 47.5, '14': 48.5,
};

const FULL_RUN = [7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 13];
const CORE_RUN = [8, 8.5, 9, 9.5, 10, 10.5, 11, 12];

const catalog: SeedProduct[] = [
  {
    sku: 'DZ5485-612', title: 'Air Jordan 1 Retro High OG "Chicago Lost & Found"', brand: 'Jordan', silhouette: 'Air Jordan 1 High',
    colorway: 'Varsity Red/Black/Sail/Muslin', releaseDate: '2022-11-19', basePriceCents: 18000, sizes: FULL_RUN, largeSizePremiumCents: 20000,
    description: 'A love letter to the original 1985 Chicago colorway, finished with cracked leather, a vintage-yellowed midsole and a nostalgic aged box.',
  },
  {
    sku: 'DD1391-100', title: 'Nike Dunk Low Retro "Panda"', brand: 'Nike', silhouette: 'Dunk Low',
    colorway: 'White/Black', releaseDate: '2021-03-10', basePriceCents: 11500, sizes: FULL_RUN,
    description: 'The everyday two-tone Dunk. Crisp leather overlays, a padded low-cut collar and a grippy rubber cupsole.',
  },
  {
    sku: 'DM0211-002', title: 'Nike Air Max 1 "Patta Waves Black"', brand: 'Nike', silhouette: 'Air Max 1',
    colorway: 'Black/Off Noir/Metallic Silver', releaseDate: '2021-11-04', basePriceCents: 16000, sizes: CORE_RUN, largeSizePremiumCents: 18000,
    description: 'Wavy mudguard detailing and premium suede on the Air Max 1, part of the celebrated Amsterdam collaboration series.',
  },
  {
    sku: 'CW2288-111', title: "Nike Air Force 1 '07 Triple White", brand: 'Nike', silhouette: 'Air Force 1 Low',
    colorway: 'White/White', releaseDate: '2020-01-01', basePriceCents: 11500, sizes: [...FULL_RUN, 14],
    description: 'The b-ball original in all-white leather with encapsulated Air cushioning. A wardrobe staple since 1982.',
  },
  {
    sku: 'FB9922-101', title: 'Nike Air Max 90 "Infrared"', brand: 'Nike', silhouette: 'Air Max 90',
    colorway: 'White/Cool Grey/Radiant Red', releaseDate: '2025-03-26', basePriceCents: 14000, sizes: CORE_RUN,
    description: 'The 1990 OG colorway returns with a visible Max Air unit, waffle outsole and Infrared accents.',
  },
  {
    sku: 'HP5582', title: 'adidas Samba OG', brand: 'adidas', silhouette: 'Samba',
    colorway: 'Cloud White/Core Black/Clear Granite', releaseDate: '2023-02-01', basePriceCents: 10000, sizes: FULL_RUN,
    description: 'Born on the pitch, adopted by the street. Soft leather upper, suede T-toe overlay and a gum rubber outsole.',
  },
  {
    sku: 'HQ8708', title: 'adidas Gazelle Indoor', brand: 'adidas', silhouette: 'Gazelle',
    colorway: 'Bliss Blue/Cloud White/Gum', releaseDate: '2023-08-15', basePriceCents: 12000, sizes: CORE_RUN,
    description: 'The indoor-court Gazelle with a translucent gum sole, nubuck upper and contrast serrated 3-Stripes.',
  },
  {
    sku: 'GW3773', title: 'adidas Yeezy Boost 350 V2 "Onyx"', brand: 'adidas', silhouette: 'Yeezy Boost 350 V2',
    colorway: 'Onyx/Onyx/Onyx', releaseDate: '2022-04-04', basePriceCents: 23000, sizes: CORE_RUN, largeSizePremiumCents: 25000,
    description: 'Tonal Primeknit upper with a monofilament side stripe on a full-length Boost midsole.',
  },
  {
    sku: 'U9060GRY', title: 'New Balance 9060 "Rain Cloud"', brand: 'New Balance', silhouette: '9060',
    colorway: 'Rain Cloud/Castlerock/Grey', releaseDate: '2023-01-12', basePriceCents: 15000, sizes: FULL_RUN,
    description: 'A Y2K-inspired runner with a sculpted, wavy midsole combining ABZORB and SBS cushioning.',
  },
  {
    sku: 'M990GL6', title: 'New Balance Made in USA 990v6 Grey', brand: 'New Balance', silhouette: '990v6',
    colorway: 'Grey/White', releaseDate: '2022-04-21', basePriceCents: 20000, sizes: FULL_RUN,
    description: 'The sixth generation of the 990, made in the USA with pigskin suede, mesh and FuelCell cushioning.',
  },
  {
    sku: 'BB550WT1', title: 'New Balance 550 White Green', brand: 'New Balance', silhouette: '550',
    colorway: 'White/Green', releaseDate: '2021-05-01', basePriceCents: 11000, sizes: CORE_RUN,
    description: "A 1989 basketball shoe revived: clean leather, perforated toe box and a low-profile cupsole.",
  },
  {
    sku: '1201A789-750', title: 'ASICS GEL-Kayano 14 "Cream Black"', brand: 'ASICS', silhouette: 'GEL-Kayano 14',
    colorway: 'Cream/Black', releaseDate: '2023-05-10', basePriceCents: 15000, sizes: CORE_RUN,
    description: 'A 2008 running archive pick with metallic overlays, GEL cushioning and a late-2000s silhouette.',
  },
  {
    sku: '1203A388-100', title: 'ASICS GEL-1130 White Pure Silver', brand: 'ASICS', silhouette: 'GEL-1130',
    colorway: 'White/Pure Silver', releaseDate: '2024-02-01', basePriceCents: 11000, sizes: CORE_RUN, soldOut: true,
    description: 'An early-2000s runner with a breathable mesh upper, silver overlays and rearfoot GEL technology.',
  },
  {
    sku: '374915-01', title: 'PUMA Suede Classic XXI', brand: 'PUMA', silhouette: 'Suede',
    colorway: 'Black/White', releaseDate: '2021-01-15', basePriceCents: 7500, sizes: FULL_RUN,
    description: 'Hip-hop and b-boy icon since 1968. Full suede upper, Formstrip and a rubber cupsole.',
  },
  {
    sku: 'A00101C', title: 'Converse Chuck 70 Hi Black', brand: 'Converse', silhouette: 'Chuck 70',
    colorway: 'Black/Egret/Black', releaseDate: '2019-06-01', basePriceCents: 9000, sizes: FULL_RUN,
    description: 'Premium heavyweight canvas, cushioned footbed and a glossy egret midsole on the 1970s-spec Chuck.',
  },
];

/** Deterministic pseudo-random stock so every seed run produces the same catalog. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const images = (p: SeedProduct) =>
  ['side', 'top', 'back'].map((view) => ({
    url: `https://placehold.co/1200x900/f4f4f5/18181b/png?text=${encodeURIComponent(`${p.silhouette} - ${view}`)}`,
    alt: `${p.title} ${view} view`,
  }));

async function seedAdmin() {
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();
  const passwordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);
  await db
    .insert(users)
    .values({ id: randomUUID(), email, passwordHash, role: 'admin' })
    .onDuplicateKeyUpdate({ set: { role: 'admin', passwordHash } });
  console.log(`  admin: ${email}`);
}

async function seedCatalog() {
  const rand = mulberry32(1985);
  let variantCount = 0;

  for (const p of catalog) {
    const slug = slugify(`${p.brand} ${p.title.replace(new RegExp(`^${p.brand}\\s+`, 'i'), '')} ${p.sku}`);
    await db
      .insert(products)
      .values({
        id: randomUUID(),
        slug,
        sku: p.sku,
        title: p.title,
        brand: p.brand,
        silhouette: p.silhouette,
        description: p.description,
        colorway: p.colorway,
        releaseDate: p.releaseDate,
        basePriceCents: p.basePriceCents,
        imagesJson: images(p),
        isActive: true,
      })
      .onDuplicateKeyUpdate({
        set: {
          slug,
          title: p.title,
          brand: p.brand,
          silhouette: p.silhouette,
          description: p.description,
          colorway: p.colorway,
          releaseDate: p.releaseDate,
          basePriceCents: p.basePriceCents,
          imagesJson: images(p),
          isActive: true,
        },
      });
    const [row] = await db.select({ id: products.id }).from(products).where(eq(products.sku, p.sku)).limit(1);
    if (!row) throw new Error(`product ${p.sku} missing after upsert`);

    for (const size of p.sizes) {
      // Mostly in stock, with some sold-out sizes for realism; mid sizes run deeper.
      const r = rand();
      const mid = size >= 9 && size <= 10.5;
      const stock = p.soldOut ? 0 : r < 0.12 ? 0 : r < 0.25 ? 1 : Math.floor(rand() * (mid ? 18 : 9)) + 2;
      const priceOverride = p.largeSizePremiumCents && size >= 12 ? p.largeSizePremiumCents : null;
      await db
        .insert(productVariants)
        .values({
          id: randomUUID(),
          productId: row.id,
          sizeUs: size.toFixed(1),
          sizeEu: (US_TO_EU[String(size)] ?? size + 33).toFixed(1),
          stockQuantity: stock,
          reservedQuantity: 0,
          priceOverrideCents: priceOverride,
        })
        // Keep reserved stock intact on re-seed; never set stock below what's reserved.
        .onDuplicateKeyUpdate({
          set: {
            stockQuantity: sql`GREATEST(${stock}, ${productVariants.reservedQuantity})`,
            priceOverrideCents: priceOverride,
          },
        });
      variantCount++;
    }
  }
  console.log(`  products: ${catalog.length}, variants: ${variantCount}`);
}

async function main() {
  console.log('Seeding database...');
  await seedAdmin();
  await seedCatalog();
  await invalidateCatalog();
  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    redis.disconnect();
  });
