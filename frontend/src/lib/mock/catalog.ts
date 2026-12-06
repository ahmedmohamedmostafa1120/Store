/**
 * Local mock catalog. The first 15 entries mirror /backend/src/db/seed.ts (same SKUs, titles,
 * prices and slug formula) so the app looks the same in mock and API mode; the rest add extra
 * colorways, conditions and under-retail asks that exercise the UI.
 */
import type { Condition, ProductDetail, ProductVariant } from '../types';
import { usToEu } from '../sizes';

type Seed = {
  sku: string;
  title: string;
  brand: string;
  silhouette: string;
  colorway: string;
  releaseDate: string;
  basePriceCents: number;
  description: string;
  sizes: number[];
  largeSizePremiumCents?: number;
  /** Market ask as a fraction of retail, e.g. 0.82 lists the pair under retail. */
  market?: number;
  soldOut?: boolean;
  condition?: Condition;
};

const FULL_RUN = [7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 13];
const CORE_RUN = [8, 8.5, 9, 9.5, 10, 10.5, 11, 12];
const WIDE_RUN = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12, 13, 14];

const seeds: Seed[] = [
  // ---- mirrors backend seed ----
  { sku: 'DZ5485-612', title: 'Air Jordan 1 Retro High OG "Chicago Lost & Found"', brand: 'Jordan', silhouette: 'Air Jordan 1 High', colorway: 'Varsity Red/Black/Sail/Muslin', releaseDate: '2022-11-19', basePriceCents: 18000, sizes: FULL_RUN, largeSizePremiumCents: 20000, description: 'A love letter to the original 1985 Chicago colorway, finished with cracked leather, a vintage-yellowed midsole and a nostalgic aged box.' },
  { sku: 'DD1391-100', title: 'Nike Dunk Low Retro "Panda"', brand: 'Nike', silhouette: 'Dunk Low', colorway: 'White/Black', releaseDate: '2021-03-10', basePriceCents: 11500, sizes: FULL_RUN, market: 0.87, description: 'The everyday two-tone Dunk. Crisp leather overlays, a padded low-cut collar and a grippy rubber cupsole.' },
  { sku: 'DM0211-002', title: 'Nike Air Max 1 "Patta Waves Black"', brand: 'Nike', silhouette: 'Air Max 1', colorway: 'Black/Off Noir/Metallic Silver', releaseDate: '2021-11-04', basePriceCents: 16000, sizes: CORE_RUN, largeSizePremiumCents: 18000, description: 'Wavy mudguard detailing and premium suede on the Air Max 1, part of the celebrated Amsterdam collaboration series.' },
  { sku: 'CW2288-111', title: "Nike Air Force 1 '07 Triple White", brand: 'Nike', silhouette: 'Air Force 1 Low', colorway: 'White/White', releaseDate: '2020-01-01', basePriceCents: 11500, sizes: [...FULL_RUN, 14], description: 'The b-ball original in all-white leather with encapsulated Air cushioning. A wardrobe staple since 1982.' },
  { sku: 'FB9922-101', title: 'Nike Air Max 90 "Infrared"', brand: 'Nike', silhouette: 'Air Max 90', colorway: 'White/Cool Grey/Radiant Red', releaseDate: '2025-03-26', basePriceCents: 14000, sizes: CORE_RUN, description: 'The 1990 OG colorway returns with a visible Max Air unit, waffle outsole and Infrared accents.' },
  { sku: 'HP5582', title: 'adidas Samba OG', brand: 'adidas', silhouette: 'Samba', colorway: 'Cloud White/Core Black/Clear Granite', releaseDate: '2023-02-01', basePriceCents: 10000, sizes: FULL_RUN, description: 'Born on the pitch, adopted by the street. Soft leather upper, suede T-toe overlay and a gum rubber outsole.' },
  { sku: 'HQ8708', title: 'adidas Gazelle Indoor', brand: 'adidas', silhouette: 'Gazelle', colorway: 'Bliss Blue/Cloud White/Gum', releaseDate: '2023-08-15', basePriceCents: 12000, sizes: CORE_RUN, market: 0.9, description: 'The indoor-court Gazelle with a translucent gum sole, nubuck upper and contrast serrated 3-Stripes.' },
  { sku: 'GW3773', title: 'adidas Yeezy Boost 350 V2 "Onyx"', brand: 'adidas', silhouette: 'Yeezy Boost 350 V2', colorway: 'Onyx/Onyx/Onyx', releaseDate: '2022-04-04', basePriceCents: 23000, sizes: CORE_RUN, largeSizePremiumCents: 25000, market: 0.78, description: 'Tonal Primeknit upper with a monofilament side stripe on a full-length Boost midsole.' },
  { sku: 'U9060GRY', title: 'New Balance 9060 "Rain Cloud"', brand: 'New Balance', silhouette: '9060', colorway: 'Rain Cloud/Castlerock/Grey', releaseDate: '2023-01-12', basePriceCents: 15000, sizes: FULL_RUN, description: 'A Y2K-inspired runner with a sculpted, wavy midsole combining ABZORB and SBS cushioning.' },
  { sku: 'M990GL6', title: 'New Balance Made in USA 990v6 Grey', brand: 'New Balance', silhouette: '990v6', colorway: 'Grey/White', releaseDate: '2022-04-21', basePriceCents: 20000, sizes: FULL_RUN, description: 'The sixth generation of the 990, made in the USA with pigskin suede, mesh and FuelCell cushioning.' },
  { sku: 'BB550WT1', title: 'New Balance 550 White Green', brand: 'New Balance', silhouette: '550', colorway: 'White/Green', releaseDate: '2021-05-01', basePriceCents: 11000, sizes: CORE_RUN, market: 0.85, description: 'A 1989 basketball shoe revived: clean leather, perforated toe box and a low-profile cupsole.' },
  { sku: '1201A789-750', title: 'ASICS GEL-Kayano 14 "Cream Black"', brand: 'ASICS', silhouette: 'GEL-Kayano 14', colorway: 'Cream/Black', releaseDate: '2023-05-10', basePriceCents: 15000, sizes: CORE_RUN, description: 'A 2008 running archive pick with metallic overlays, GEL cushioning and a late-2000s silhouette.' },
  { sku: '1203A388-100', title: 'ASICS GEL-1130 White Pure Silver', brand: 'ASICS', silhouette: 'GEL-1130', colorway: 'White/Pure Silver', releaseDate: '2024-02-01', basePriceCents: 11000, sizes: CORE_RUN, soldOut: true, description: 'An early-2000s runner with a breathable mesh upper, silver overlays and rearfoot GEL technology.' },
  { sku: '374915-01', title: 'PUMA Suede Classic XXI', brand: 'PUMA', silhouette: 'Suede', colorway: 'Black/White', releaseDate: '2021-01-15', basePriceCents: 7500, sizes: FULL_RUN, description: 'Hip-hop and b-boy icon since 1968. Full suede upper, Formstrip and a rubber cupsole.' },
  { sku: 'A00101C', title: 'Converse Chuck 70 Hi Black', brand: 'Converse', silhouette: 'Chuck 70', colorway: 'Black/Egret/Black', releaseDate: '2019-06-01', basePriceCents: 9000, sizes: FULL_RUN, description: 'Premium heavyweight canvas, cushioned footbed and a glossy egret midsole on the 1970s-spec Chuck.' },
  // ---- extra colorways and conditions (mock only) ----
  { sku: 'DD1391-103', title: 'Nike Dunk Low Retro "Grey Fog"', brand: 'Nike', silhouette: 'Dunk Low', colorway: 'White/Grey Fog', releaseDate: '2021-09-10', basePriceCents: 11500, sizes: FULL_RUN, market: 0.92, description: 'Soft grey overlays on a white leather base. The quiet alternative to the Panda.' },
  { sku: 'DD1391-602', title: 'Nike Dunk Low Retro "University Red"', brand: 'Nike', silhouette: 'Dunk Low', colorway: 'White/University Red', releaseDate: '2024-05-02', basePriceCents: 11500, sizes: CORE_RUN, description: 'College-team colorblocking in University Red over a white leather base.' },
  { sku: 'DD1391-300', title: 'Nike Dunk Low Retro "Pine Green"', brand: 'Nike', silhouette: 'Dunk Low', colorway: 'White/Pine Green/Gum', releaseDate: '2025-08-21', basePriceCents: 12000, sizes: CORE_RUN, condition: 'new-no-box', market: 0.8, description: 'Deep pine overlays and a gum outsole. Pair ships without the original box.' },
  { sku: 'DZ5485-042', title: 'Air Jordan 1 Retro High OG "Royal Reimagined"', brand: 'Jordan', silhouette: 'Air Jordan 1 High', colorway: 'Black/Royal Blue/White/Sail', releaseDate: '2023-11-04', basePriceCents: 18000, sizes: FULL_RUN, market: 0.94, description: 'The 1985 Royal colorway reworked with suede overlays and a vintage sail midsole.' },
  { sku: '555088-063', title: 'Air Jordan 1 Retro High OG "Shadow"', brand: 'Jordan', silhouette: 'Air Jordan 1 High', colorway: 'Black/Medium Grey/White', releaseDate: '2018-04-14', basePriceCents: 16000, sizes: CORE_RUN, condition: 'used', market: 0.86, description: 'Tumbled leather in black and medium grey. Lightly worn, inspected and cleaned before listing.' },
  { sku: 'FV5029-006', title: 'Air Jordan 4 Retro "Bred Reimagined"', brand: 'Jordan', silhouette: 'Air Jordan 4', colorway: 'Black/Fire Red/Cement Grey/Summit White', releaseDate: '2024-02-17', basePriceCents: 21500, sizes: FULL_RUN, largeSizePremiumCents: 23000, description: 'The 1989 Bred in full-grain leather instead of nubuck, with the OG Nike Air heel branding.' },
  { sku: 'DH6927-111', title: 'Air Jordan 4 Retro "Military Black"', brand: 'Jordan', silhouette: 'Air Jordan 4', colorway: 'White/Black/Neutral Grey', releaseDate: '2022-05-21', basePriceCents: 21000, sizes: CORE_RUN, description: 'White leather with black and neutral grey accents in the Military colorblocking.' },
  { sku: 'IE3437', title: 'adidas Samba OG "Black White Gum"', brand: 'adidas', silhouette: 'Samba', colorway: 'Core Black/Cloud White/Gum', releaseDate: '2024-01-12', basePriceCents: 10000, sizes: WIDE_RUN, description: 'The inverse Samba: black leather, white stripes and the signature gum outsole.' },
  { sku: 'BB7662', title: 'adidas Gazelle "Core Black"', brand: 'adidas', silhouette: 'Gazelle', colorway: 'Core Black/Cloud White/Gold', releaseDate: '2022-10-01', basePriceCents: 10000, sizes: FULL_RUN, market: 0.88, description: 'Suede Gazelle in core black with white serrated stripes and gold foil lettering.' },
  { sku: 'U9060BLK', title: 'New Balance 9060 "Black Castlerock"', brand: 'New Balance', silhouette: '9060', colorway: 'Black/Castlerock/Grey', releaseDate: '2023-06-01', basePriceCents: 15000, sizes: CORE_RUN, description: 'Tonal black suede and mesh over the wave-sculpted 9060 midsole.' },
  { sku: 'BB550PB1', title: 'New Balance 550 "White Grey"', brand: 'New Balance', silhouette: '550', colorway: 'White/Grey', releaseDate: '2022-03-01', basePriceCents: 11000, sizes: FULL_RUN, condition: 'new-no-box', market: 0.82, description: 'Clean white leather with grey suede accents. Replacement box.' },
  { sku: '1201A019-108', title: 'ASICS GEL-Kayano 14 "White Midnight"', brand: 'ASICS', silhouette: 'GEL-Kayano 14', colorway: 'White/Navy/Silver', releaseDate: '2024-09-12', basePriceCents: 15000, sizes: CORE_RUN, description: 'White mesh with midnight navy and silver overlays on the archive runner.' },
  { sku: 'FD2722-002', title: 'Nike Pegasus 41', brand: 'Nike', silhouette: 'Pegasus 41', colorway: 'Black/White/Anthracite', releaseDate: '2024-06-01', basePriceCents: 14000, sizes: WIDE_RUN, market: 0.79, description: 'Responsive ReactX foam and Air Zoom units front and back. The daily trainer, all-black.' },
  { sku: 'FB9149-101', title: 'Nike Zoom Vomero 5 "Photon Dust"', brand: 'Nike', silhouette: 'Zoom Vomero 5', colorway: 'Photon Dust/Metallic Silver/Grey', releaseDate: '2024-03-15', basePriceCents: 16000, sizes: CORE_RUN, description: 'Layered mesh, synthetic overlays and plastic caging on a Zoom Air cushioned runner.' },
  { sku: 'A06080C', title: 'Converse Chuck 70 Hi "Parchment"', brand: 'Converse', silhouette: 'Chuck 70', colorway: 'Egret/Egret/Black', releaseDate: '2025-04-01', basePriceCents: 9000, sizes: WIDE_RUN, description: 'Unbleached parchment canvas on the 1970s-spec Chuck with a glossy egret midsole.' },
];

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same slug formula as the backend seed. */
export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Deterministic UUID-shaped ids so carts and orders survive reloads. */
function fakeUuid(seed: string) {
  let h = 2166136261;
  const out: string[] = [];
  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ (round + 1), 2246822507) >>> 0;
    out.push(h.toString(16).padStart(8, '0'));
  }
  const hex = out.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function build(): ProductDetail[] {
  const rand = mulberry32(1985);
  return seeds.map((p) => {
    const slug = slugify(`${p.brand} ${p.title.replace(new RegExp(`^${p.brand}\\s+`, 'i'), '')} ${p.sku}`);
    const id = fakeUuid(p.sku);
    const variants: ProductVariant[] = p.sizes.map((size) => {
      const r = rand();
      const mid = size >= 9 && size <= 10.5;
      const stock = p.soldOut ? 0 : r < 0.12 ? 0 : r < 0.25 ? 1 : r < 0.32 ? 2 : Math.floor(rand() * (mid ? 18 : 9)) + 3;
      const large = p.largeSizePremiumCents && size >= 12 ? p.largeSizePremiumCents : null;
      // Under-retail listings vary a little by size, like a real marketplace ask.
      const ask = p.market ? Math.round((p.basePriceCents * (p.market + (rand() - 0.5) * 0.06)) / 500) * 500 : null;
      const priceCents = large ?? ask ?? p.basePriceCents;
      return { id: fakeUuid(`${p.sku}:${size}`), sizeUs: size, sizeEu: usToEu(size), priceCents, availableQuantity: stock, inStock: stock > 0 };
    });
    return {
      id,
      slug,
      sku: p.sku,
      title: p.title,
      brand: p.brand,
      silhouette: p.silhouette,
      description: p.description,
      colorway: p.colorway,
      releaseDate: p.releaseDate,
      basePriceCents: p.basePriceCents,
      images: [],
      isActive: true,
      variants,
      createdAt: `${p.releaseDate}T09:00:00.000Z`,
      condition: p.condition ?? 'new',
    };
  });
}

export const mockProducts: ProductDetail[] = build();
