import { Bookmark, X } from 'lucide-react';
import { Link } from 'react-router';
import { useUi } from '@/app/ui-state';
import { Drawer } from '@/components/ui/Drawer';
import { Price } from '@/components/ui/Price';
import { resolveImage } from '@/lib/sneaker-art';
import { useWishlist } from './wishlist';

export function WishlistDrawer() {
  const { panel, close } = useUi();
  const { items, remove } = useWishlist();
  return (
    <Drawer
      open={panel === 'wishlist'}
      onClose={close}
      title={
        <>
          Saved <span className="font-mono font-normal text-muted">({items.length})</span>
        </>
      }
    >
      {items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-8 text-center">
          <Bookmark size={28} strokeWidth={1.25} className="text-subtle" />
          <p className="mt-4 font-semibold">Nothing saved yet</p>
          <p className="mt-1 text-sm text-muted">Tap the bookmark on any sneaker to keep an eye on it.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line px-5">
          {items.map((p) => {
            const img = resolveImage(p.image, p);
            return (
              <li key={p.id} className="flex gap-4 py-4">
                <Link to={`/product/${p.slug}`} onClick={close} className="shrink-0">
                  <img src={img.src} alt={img.alt} className="aspect-[4/3] w-24 border border-line bg-studio object-contain" />
                </Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/product/${p.slug}`} onClick={close} className="line-clamp-2 text-sm font-semibold leading-snug hover:underline">
                    {p.title}
                  </Link>
                  <p className="mt-0.5 font-mono text-[11px] text-subtle">{p.sku}</p>
                  <div className="mt-1.5">
                    {p.inStock ? <Price cents={p.fromPriceCents} retailCents={p.basePriceCents} size="sm" /> : <span className="text-xs font-semibold text-muted">Sold out</span>}
                  </div>
                </div>
                <button type="button" onClick={() => remove(p.id)} className="self-start p-1 text-muted hover:text-ink" aria-label={`Remove ${p.title} from saved`}>
                  <X size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
