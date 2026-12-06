import { createBrowserRouter } from 'react-router';
import { Layout } from '@/components/layout/Layout';
import { ErrorPanel, RouteError } from '@/components/ui/ErrorBoundary';
import { ShopPage } from '@/features/catalog/ShopPage';
import { HomePage } from '@/features/home/HomePage';
import { ProductPage } from '@/features/product/ProductPage';

export const router = createBrowserRouter([
  {
    element: <Layout />,
    errorElement: <RouteError />,
    // Shown while a lazily loaded route (checkout, account) is fetched on a direct visit.
    hydrateFallbackElement: <div className="min-h-screen bg-paper" aria-busy="true" />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'shop', element: <ShopPage /> },
      { path: 'product/:slug', element: <ProductPage /> },
      // Checkout and account are split out so the browsing bundle stays small.
      { path: 'checkout', lazy: async () => ({ Component: (await import('@/features/checkout/CheckoutPage')).CheckoutPage }) },
      { path: 'account', lazy: async () => ({ Component: (await import('@/features/account/AccountPage')).AccountPage }) },
      { path: '*', element: <ErrorPanel title="Page not found" message="That URL doesn't match anything in the store." /> },
    ],
  },
]);
