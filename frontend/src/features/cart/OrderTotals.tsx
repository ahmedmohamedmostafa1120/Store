import { formatPrice } from '@/lib/format';
import type { Cart } from '@/lib/types';
import { findPromo, promoDiscount, useAppliedPromo } from './promo';
import { useApiMode } from '@/lib/queries';

export function useTotals(cart: Pick<Cart, 'subtotalCents' | 'shippingCents'>) {
  const [applied] = useAppliedPromo();
  const mode = useApiMode();
  const promo = mode.data?.kind === 'mock' && applied ? findPromo(applied) : null;
  const { discountCents, shippingCents, eligible } = promoDiscount(promo, cart.subtotalCents, cart.shippingCents);
  return { promo, eligible, discountCents, shippingCents, totalCents: cart.subtotalCents - discountCents + shippingCents };
}

export function OrderTotals({ cart, emphasize = true }: { cart: Pick<Cart, 'subtotalCents' | 'shippingCents'>; emphasize?: boolean }) {
  const t = useTotals(cart);
  return (
    <dl className="space-y-1.5 text-sm">
      <div className="flex justify-between">
        <dt className="text-muted">Subtotal</dt>
        <dd className="tabular-nums">{formatPrice(cart.subtotalCents)}</dd>
      </div>
      {t.promo && t.discountCents > 0 ? (
        <div className="flex justify-between">
          <dt className="text-muted">
            Promo <span className="font-mono text-xs">{t.promo.code}</span>
          </dt>
          <dd className="tabular-nums text-accent">−{formatPrice(t.discountCents)}</dd>
        </div>
      ) : null}
      {t.promo && !t.eligible ? <p className="text-xs text-muted">{t.promo.code} applies to orders over {formatPrice(t.promo.minSubtotalCents ?? 0)}.</p> : null}
      <div className="flex justify-between">
        <dt className="text-muted">Shipping</dt>
        <dd className="tabular-nums">{cart.subtotalCents === 0 ? '—' : t.shippingCents === 0 ? 'Free' : formatPrice(t.shippingCents)}</dd>
      </div>
      <div className={emphasize ? 'flex justify-between border-t border-line pt-3 text-base font-bold' : 'flex justify-between font-semibold'}>
        <dt>Total</dt>
        <dd className="tabular-nums">{formatPrice(t.totalCents)}</dd>
      </div>
    </dl>
  );
}
