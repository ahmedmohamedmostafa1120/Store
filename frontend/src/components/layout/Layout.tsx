import { useEffect } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useSessionSync } from '@/features/account/auth';
import { CartDrawer } from '@/features/cart/CartDrawer';
import { WishlistDrawer } from '@/features/wishlist/WishlistDrawer';
import { useUi } from '@/app/ui-state';
import { Footer } from './Footer';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { ModeBanner } from './ModeBanner';

export function Layout() {
  const location = useLocation();
  const { close } = useUi();
  useEffect(() => close(), [location.pathname, close]);
  useSessionSync();

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only z-50 bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
        Skip to content
      </a>
      <ModeBanner />
      <Header />
      <main id="main" className="flex-1">
        <ErrorBoundary resetKey={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <Footer />
      <ErrorBoundary fallback={() => null}>
        <CartDrawer />
        <WishlistDrawer />
        <MobileNav />
      </ErrorBoundary>
      <ScrollRestoration getKey={(loc) => loc.pathname} />
    </div>
  );
}
