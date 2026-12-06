import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { ProductCard, ProductCardSkeleton } from '@/features/catalog/ProductCard';
import { Rail } from '@/features/product/ProductRails';
import { useRecentlyViewed } from '@/features/product/recently-viewed';
import { colorwayGroups, isRunning } from '@/lib/catalog';
import { useCatalogIndex } from '@/lib/queries';
import { sneakerRender } from '@/lib/sneaker-art';

const tiles = [
  { title: 'Jordan', to: '/shop?brand=Jordan', colorway: 'Varsity Red/Black/Sail', silhouette: 'Air Jordan 1 High' },
  { title: 'Dunk', to: '/shop?silhouette=Dunk%20Low', colorway: 'White/Black', silhouette: 'Dunk Low' },
  { title: 'Running', to: '/shop?category=running', colorway: 'Cream/Black', silhouette: 'GEL-Kayano 14' },
  { title: 'Under Retail', to: '/shop?deal=under-retail', colorway: 'Onyx/Onyx', silhouette: 'Boost 350', accent: true },
];

const railItem = 'w-[240px] shrink-0 snap-start md:w-[280px]';

export function HomePage() {
  const index = useCatalogIndex();
  const { items: recent } = useRecentlyViewed();
  const all = useMemo(() => index.data ?? [], [index.data]);
  const groups = useMemo(() => colorwayGroups(all), [all]);
  const latest = useMemo(() => [...all].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 10), [all]);
  const deals = useMemo(() => all.filter((p) => p.inStock && p.fromPriceCents < p.basePriceCents).slice(0, 10), [all]);
  const running = useMemo(() => all.filter((p) => isRunning(p.silhouette)).slice(0, 10), [all]);

  const rail = (items: typeof all) =>
    index.isPending
      ? [0, 1, 2, 3].map((i) => (
          <div key={i} className={railItem}>
            <ProductCardSkeleton />
          </div>
        ))
      : items.map((p) => (
          <div key={p.id} className={railItem}>
            <ProductCard product={p} colorways={groups.get(`${p.brand}|${p.silhouette}`)} />
          </div>
        ));

  return (
    <div className="mx-auto max-w-[1440px] px-4 md:px-6">
      <section className="grid border-x border-b border-line bg-surface md:grid-cols-2">
        <div className="flex flex-col justify-between gap-10 p-8 md:p-12">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Authenticated marketplace · Est. 2026</p>
            <h1 className="mt-4 text-5xl font-extrabold leading-[0.95] tracking-tightest md:text-7xl">
              Verified pairs.
              <br />
              No guesswork.
            </h1>
            <p className="mt-5 max-w-md text-base text-muted">
              Every sneaker is inspected by hand before it ships. Shop deadstock grails, everyday staples and pairs listed under retail.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/shop?sort=release_date" className="inline-flex h-12 items-center gap-2 bg-accent px-6 text-sm font-semibold text-white hover:bg-accent-dark">
              Shop new releases <ArrowRight size={16} />
            </Link>
            <Link to="/shop" className="inline-flex h-12 items-center border border-ink px-6 text-sm font-semibold hover:bg-ink hover:text-white">
              Browse all
            </Link>
          </div>
        </div>
        <Link to="/shop?brand=Jordan" className="group relative block border-t border-line bg-studio md:border-l md:border-t-0">
          <img src={sneakerRender('Varsity Red/Black/Sail/Muslin', 'Air Jordan 1 High', 'side')} alt="Air Jordan 1 High in Varsity Red, Black and Sail" className="aspect-[4/3] h-full w-full object-contain transition-transform duration-700 group-hover:scale-[1.04]" />
          <span className="absolute bottom-4 left-4 font-mono text-[11px] uppercase tracking-wider text-muted">Featured · Air Jordan 1 High OG</span>
        </Link>
      </section>

      <section className="mt-10 grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-4" aria-label="Categories">
        {tiles.map((t) => (
          <Link key={t.title} to={t.to} className="group bg-surface">
            <div className="overflow-hidden bg-studio">
              <img src={sneakerRender(t.colorway, t.silhouette, 'side')} alt="" className="aspect-[4/3] w-full object-contain transition-transform duration-500 group-hover:scale-[1.06]" />
            </div>
            <div className="flex items-center justify-between border-t border-line px-4 py-3">
              <span className={t.accent ? 'text-sm font-bold text-accent' : 'text-sm font-bold'}>{t.title}</span>
              <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
            </div>
          </Link>
        ))}
      </section>

      <Rail title="Under retail right now" eyebrow="Priced below original retail">
        {rail(deals)}
      </Rail>
      <Rail title="Latest releases" eyebrow="By release date">
        {rail(latest)}
      </Rail>
      <Rail title="Running" eyebrow="Archive runners and daily trainers">
        {rail(running)}
      </Rail>
      {recent.length ? (
        <Rail title="Recently viewed">
          {recent.slice(0, 10).map((p) => (
            <div key={p.id} className={railItem}>
              <ProductCard product={p} />
            </div>
          ))}
        </Rail>
      ) : null}
    </div>
  );
}
