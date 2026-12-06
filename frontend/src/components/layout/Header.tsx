import { Bookmark, Menu, ShoppingBag, User } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router';
import { useUi } from '@/app/ui-state';
import { useCart } from '@/features/cart/cart';
import { useSession } from '@/features/account/auth';
import { useWishlist } from '@/features/wishlist/wishlist';
import { cn } from '@/lib/cn';
import { config } from '@/lib/config';
import { formatPrice } from '@/lib/format';
import { SearchBar } from './SearchBar';

export const categoryLinks = [
  { label: 'New Releases', to: '/shop?sort=release_date' },
  { label: 'Jordan', to: '/shop?brand=Jordan' },
  { label: 'Dunk', to: '/shop?silhouette=Dunk%20Low' },
  { label: 'Running', to: '/shop?category=running' },
  { label: 'Under Retail', to: '/shop?deal=under-retail', accent: true },
  { label: 'Shop All', to: '/shop' },
];

export function Wordmark({ className }: { className?: string }) {
  const [a, b] = config.brandName.split(' ');
  return (
    <Link to="/" className={cn('flex shrink-0 items-baseline text-[19px] font-extrabold uppercase leading-none tracking-tightest', className)} aria-label={`${config.brandName} home`}>
      {a}
      <span className="mx-[3px] inline-block h-[3px] w-2.5 translate-y-[-5px] bg-accent" aria-hidden />
      {b}
    </Link>
  );
}

function IconButton({ label, onClick, to, children, badge }: { label: string; onClick?: () => void; to?: string; children: React.ReactNode; badge?: number }) {
  const inner = (
    <>
      {children}
      {badge ? (
        <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center bg-ink px-1 font-mono text-[10px] font-medium leading-none text-white" aria-hidden>
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </>
  );
  const cls = 'relative flex h-10 w-10 items-center justify-center hover:bg-studio';
  const aria = badge ? `${label}, ${badge} item${badge === 1 ? '' : 's'}` : label;
  return to ? (
    <Link to={to} className={cls} aria-label={aria}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} aria-label={aria}>
      {inner}
    </button>
  );
}

export function Header() {
  const { open } = useUi();
  const cart = useCart();
  const wishlist = useWishlist();
  const session = useSession();
  const ref = useRef<HTMLElement>(null);

  // Expose the sticky header height so sticky toolbars and galleries sit right below it.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header ref={ref} className="sticky top-0 z-30 border-b border-line bg-surface">
      <div className="hidden border-b border-line bg-ink text-white md:block">
        <div className="mx-auto flex h-8 max-w-[1440px] items-center justify-between px-6 font-mono text-[11px] tracking-wide">
          <span>Every pair verified by hand before it ships</span>
          <span className="text-white/70">Free shipping over {formatPrice(config.freeShippingThresholdCents)} · 30-day returns on unworn pairs</span>
        </div>
      </div>

      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 md:gap-8 md:px-6">
        <button type="button" className="-ml-2 flex h-10 w-10 items-center justify-center hover:bg-studio lg:hidden" aria-label="Open menu" onClick={() => open('nav')}>
          <Menu size={20} strokeWidth={1.5} />
        </button>
        <Wordmark />
        <div className="hidden max-w-2xl flex-1 md:block">
          <SearchBar />
        </div>
        <div className="ml-auto flex items-center">
          <IconButton label={session.data ? 'Your account' : 'Sign in'} to="/account">
            <User size={20} strokeWidth={1.5} />
          </IconButton>
          <IconButton label="Saved sneakers" onClick={() => open('wishlist')} badge={wishlist.items.length}>
            <Bookmark size={20} strokeWidth={1.5} />
          </IconButton>
          <IconButton label="Cart" onClick={() => open('cart')} badge={cart.data?.itemCount}>
            <ShoppingBag size={20} strokeWidth={1.5} />
          </IconButton>
        </div>
      </div>

      <div className="px-4 pb-3 md:hidden">
        <SearchBar />
      </div>

      <nav aria-label="Categories" className="hidden border-t border-line lg:block">
        <ul className="mx-auto flex h-11 max-w-[1440px] items-center gap-7 px-6 text-[13px] font-semibold tracking-tight">
          {categoryLinks.map((c) => (
            <li key={c.label}>
              <NavLink
                to={c.to}
                className={({ isActive }) => cn('relative py-3 hover:underline hover:underline-offset-[14px] hover:decoration-2', c.accent && 'text-accent', isActive && c.to === '/shop' && 'underline underline-offset-[14px] decoration-2')}
              >
                {c.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
