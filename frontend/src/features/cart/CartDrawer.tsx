import { ShoppingBag } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { useUi } from '@/app/ui-state';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCart } from './cart';
import { CartLineItem } from './CartLineItem';
import { FreeShippingBar } from './FreeShippingBar';
import { OrderTotals } from './OrderTotals';
import { PromoCode } from './PromoCode';

export function CartDrawer() {
  const { panel, close } = useUi();
  const cart = useCart();
  const navigate = useNavigate();
  const items = cart.data?.items ?? [];
  const blocked = items.some((l) => !l.isAvailable);

  return (
    <Drawer
      open={panel === 'cart'}
      onClose={close}
      title={
        <>
          Cart <span className="font-mono font-normal text-muted">({cart.data?.itemCount ?? 0})</span>
        </>
      }
      footer={
        items.length ? (
          <div className="space-y-4">
            <PromoCode />
            <OrderTotals cart={cart.data!} />
            <Button
              variant="primary"
              size="lg"
              block
              disabled={blocked}
              onClick={() => {
                close();
                navigate('/checkout');
              }}
            >
              Checkout
            </Button>
            {blocked ? <p className="text-center text-xs text-accent">Fix the highlighted items to continue.</p> : null}
          </div>
        ) : undefined
      }
    >
      {cart.isPending ? (
        <div className="space-y-4 p-5">
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-4">
              <Skeleton className="aspect-[4/3] w-24" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-8 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : cart.isError ? (
        <div className="p-5">
          <ErrorState error={cart.error} onRetry={() => cart.refetch()} title="Could not load your cart" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center px-8 text-center">
          <ShoppingBag size={28} strokeWidth={1.25} className="text-subtle" />
          <p className="mt-4 font-semibold">Your cart is empty</p>
          <p className="mt-1 text-sm text-muted">Pick a size on any product to add it here.</p>
          <Link to="/shop" onClick={close} className="mt-6 inline-flex h-10 items-center bg-ink px-5 text-sm font-semibold text-white hover:bg-[#2a2a2a]">
            Shop sneakers
          </Link>
        </div>
      ) : (
        <div className="px-5">
          <div className="border-b border-line py-4">
            <FreeShippingBar subtotalCents={cart.data!.subtotalCents} />
          </div>
          <ul className="divide-y divide-line">
            {items.map((l) => (
              <CartLineItem key={l.id} line={l} onNavigate={close} />
            ))}
          </ul>
        </div>
      )}
    </Drawer>
  );
}
