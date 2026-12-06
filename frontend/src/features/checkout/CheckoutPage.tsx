import { useQueryClient } from '@tanstack/react-query';
import { Check, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Checkbox, SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { AuthForm } from '@/features/account/AuthForm';
import { useSession } from '@/features/account/auth';
import { OrderTimeline } from '@/features/account/OrderTimeline';
import { useSavedAddresses } from '@/features/account/preferences';
import { useCart } from '@/features/cart/cart';
import { CartLineItem } from '@/features/cart/CartLineItem';
import { FreeShippingBar } from '@/features/cart/FreeShippingBar';
import { OrderTotals, useTotals } from '@/features/cart/OrderTotals';
import { PromoCode } from '@/features/cart/PromoCode';
import { isStockConflict, refreshStockAfterConflict, stockConflicts, stockProblemsOf, useStockConflicts } from '@/features/cart/stock-conflicts';
import { useAppliedPromo } from '@/features/cart/promo';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatPrice, shortId } from '@/lib/format';
import { qk, useApiMode } from '@/lib/queries';
import { fmtSize } from '@/lib/sizes';
import type { CheckoutResult, ShippingAddress } from '@/lib/types';
import { countries, usStates } from './regions';
import { StockConflictPanel } from './StockConflictPanel';
import { fieldErrors, formatCardNumber, formatExpiry, paymentSchema, shippingSchema, type PaymentForm, type ShippingForm } from './schemas';

const STEPS = ['Shipping', 'Payment', 'Review'] as const;
type Step = 0 | 1 | 2;
/** Promo discounts only exist client-side (mock mode), so keep what the shopper saw at placement. */
type Placed = { result: CheckoutResult; promoCode?: string; discountCents: number; totalCents: number; shippingCents: number };

const blankAddress: ShippingForm = { fullName: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US', phone: '' };
const blankPayment: PaymentForm = { cardName: '', cardNumber: '', expiry: '', cvc: '' };

/** Optional fields come back as '' from inputs; the backend wants them omitted. */
function clean(a: ShippingAddress): ShippingAddress {
  const out = { ...a };
  (['line2', 'state', 'phone'] as const).forEach((k) => {
    if (!out[k]) delete out[k];
  });
  return out;
}

export function CheckoutPage() {
  const session = useSession();
  const cart = useCart();
  const [result, setResult] = useState<Placed | null>(null);

  if (result) return <Confirmation placed={result} />;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-10 md:px-6">
      <div className="flex items-center justify-between border-b border-line py-6">
        <h1 className="text-3xl font-extrabold tracking-tightest">Checkout</h1>
        <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
          <Lock size={12} /> Secure checkout
        </span>
      </div>

      {cart.isPending || session.isPending ? (
        <div className="grid gap-10 pt-8 lg:grid-cols-[1fr_400px]">
          <Skeleton className="h-[480px]" />
          <Skeleton className="h-[360px]" />
        </div>
      ) : cart.isError ? (
        <div className="pt-8">
          <ErrorState error={cart.error} onRetry={() => cart.refetch()} title="Could not load your cart" />
        </div>
      ) : !cart.data?.items.length ? (
        <div className="pt-8">
          <EmptyState
            title="Your cart is empty"
            body="Add a pair to start checkout."
            action={
              <Link to="/shop" className="inline-flex h-10 items-center bg-ink px-5 text-sm font-semibold text-white">
                Shop sneakers
              </Link>
            }
          />
        </div>
      ) : !session.data ? (
        <div className="grid gap-10 pt-8 lg:grid-cols-[1fr_400px]">
          <div className="max-w-md">
            <AuthForm intro="Sign in or create an account to check out. Your cart comes with you." />
          </div>
          <Summary />
        </div>
      ) : (
        <CheckoutFlow onDone={setResult} />
      )}
    </div>
  );
}

function Summary({ step }: { step?: Step }) {
  const cart = useCart();
  const c = cart.data!;
  return (
    <aside className="h-fit border border-line bg-surface lg:sticky lg:top-[calc(var(--header-h,64px)+24px)]" aria-label="Order summary">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-xs font-bold uppercase tracking-wider">Order summary</h2>
        <span className="font-mono text-xs text-muted">
          {c.itemCount} item{c.itemCount === 1 ? '' : 's'}
        </span>
      </div>
      <div className="px-5">
        <ul className="divide-y divide-line">
          {c.items.map((l) => (
            <CartLineItem key={l.id} line={l} compact={step === 2} />
          ))}
        </ul>
      </div>
      <div className="space-y-4 border-t border-line p-5">
        <FreeShippingBar subtotalCents={c.subtotalCents} />
        <PromoCode />
        <OrderTotals cart={c} />
      </div>
    </aside>
  );
}

function Stepper({ step, onJump }: { step: Step; onJump: (s: Step) => void }) {
  return (
    <ol className="mb-8 grid grid-cols-3 border border-line bg-surface">
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <li key={label} className={cn(i > 0 && 'border-l border-line')}>
            <button
              type="button"
              disabled={!done}
              onClick={() => onJump(i as Step)}
              aria-current={active ? 'step' : undefined}
              className={cn('flex h-12 w-full items-center gap-2.5 px-4 text-left text-sm', active ? 'font-bold' : done ? 'font-medium hover:bg-studio' : 'text-subtle')}
            >
              <span className={cn('flex h-5 w-5 items-center justify-center font-mono text-[11px]', done || active ? 'bg-ink text-white' : 'border border-line-strong')}>
                {done ? <Check size={12} strokeWidth={2.5} /> : i + 1}
              </span>
              {label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function CheckoutFlow({ onDone }: { onDone: (r: Placed) => void }) {
  const [step, setStep] = useState<Step>(0);
  const [saved, setSaved] = useSavedAddresses();
  const defaultAddress = saved.find((a) => a.isDefault) ?? saved[0];
  const [address, setAddress] = useState<ShippingForm>(defaultAddress ? { ...blankAddress, ...defaultAddress } : blankAddress);
  const [addressErrors, setAddressErrors] = useState<Record<string, string>>({});
  const [saveAddress, setSaveAddress] = useState(saved.length === 0);
  const [payment, setPayment] = useState<PaymentForm>(blankPayment);
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  const [parsedAddress, setParsedAddress] = useState<ShippingAddress | null>(null);
  const [cardLast4, setCardLast4] = useState('');
  // One key per checkout attempt: retries (double clicks, flaky network) replay the same order.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<unknown>(null);
  const conflicts = useStockConflicts();
  const cart = useCart();
  const qc = useQueryClient();
  const [, setPromo] = useAppliedPromo();
  const totals = useTotals(cart.data ?? { subtotalCents: 0, shippingCents: 0 });

  const setA = (k: keyof ShippingForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setAddress((a) => ({ ...a, [k]: e.target.value }));
    if (addressErrors[k]) setAddressErrors(({ [k]: _drop, ...rest }) => rest);
  };
  const setP = (k: keyof PaymentForm, fmt?: (v: string) => string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setPayment((p) => ({ ...p, [k]: fmt ? fmt(e.target.value) : e.target.value }));
    if (paymentErrors[k]) setPaymentErrors(({ [k]: _drop, ...rest }) => rest);
  };

  const submitShipping = (e: React.FormEvent) => {
    e.preventDefault();
    const r = shippingSchema.safeParse(address);
    if (!r.success) return setAddressErrors(fieldErrors(r.error));
    const a = clean(r.data);
    setParsedAddress(a);
    if (saveAddress && !saved.some((s) => s.line1 === a.line1 && s.postalCode === a.postalCode)) {
      setSaved((prev) => [...prev, { ...a, id: crypto.randomUUID(), label: a.city, isDefault: prev.length === 0 }]);
    }
    setStep(1);
  };

  const submitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const r = paymentSchema.safeParse(payment);
    if (!r.success) return setPaymentErrors(fieldErrors(r.error));
    setCardLast4(r.data.cardNumber.slice(-4));
    setStep(2);
  };

  const place = async () => {
    if (!parsedAddress) return setStep(0);
    setPlacing(true);
    setPlaceError(null);
    try {
      const res = await api.checkout({ shippingAddress: parsedAddress }, idempotencyKey);
      const discount = totals.promo && totals.eligible ? totals : null;
      const placed: Placed = {
        result: res,
        promoCode: discount?.promo?.code,
        discountCents: discount?.discountCents ?? 0,
        shippingCents: discount ? discount.shippingCents : res.order.shippingCents,
        totalCents: discount ? res.order.subtotalCents - discount.discountCents + discount.shippingCents : res.order.totalCents,
      };
      setPromo(null);
      qc.invalidateQueries({ queryKey: qk.cart });
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: ['products'] });
      setIdempotencyKey(crypto.randomUUID());
      stockConflicts.clear();
      onDone(placed);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (isStockConflict(err)) {
        // Lost a race for the last pair(s): refetch live stock, then show what changed.
        await refreshStockAfterConflict(qc, stockProblemsOf(err));
        setPlaceError(null);
      } else {
        setPlaceError(err);
      }
      // The cart is about to change, so the next attempt is a new checkout with a new key.
      if (err instanceof ApiError && (err.status === 409 || err.code === 'CART_EMPTY')) {
        qc.invalidateQueries({ queryKey: qk.cart });
        setIdempotencyKey(crypto.randomUUID());
      }
      if (err instanceof ApiError && err.status === 401) qc.setQueryData(qk.session, null);
    } finally {
      setPlacing(false);
    }
  };

  const blocked = cart.data?.items.some((l) => !l.isAvailable);

  return (
    <div className="grid gap-10 pt-8 lg:grid-cols-[1fr_400px]">
      <div className="min-w-0">
        <Stepper step={step} onJump={setStep} />

        {step === 0 ? (
          <form onSubmit={submitShipping} noValidate className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight">Shipping address</h2>
            {saved.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {saved.map((s) => {
                  const active = address.line1 === s.line1 && address.postalCode === s.postalCode;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setAddress({ ...blankAddress, ...s });
                        setAddressErrors({});
                        setSaveAddress(false);
                      }}
                      className={cn('border p-3 text-left text-sm', active ? 'border-ink bg-surface' : 'border-line bg-surface hover:border-line-strong')}
                    >
                      <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">{s.label}</span>
                      <span className="mt-1 block font-semibold">{s.fullName}</span>
                      <span className="block text-muted">
                        {s.line1}, {s.city} {s.postalCode}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField className="sm:col-span-2" label="Full name" autoComplete="name" value={address.fullName} onChange={setA('fullName')} error={addressErrors.fullName} />
              <TextField className="sm:col-span-2" label="Street address" autoComplete="address-line1" value={address.line1} onChange={setA('line1')} error={addressErrors.line1} />
              <TextField className="sm:col-span-2" label="Apartment, suite (optional)" autoComplete="address-line2" value={address.line2 ?? ''} onChange={setA('line2')} error={addressErrors.line2} />
              <TextField label="City" autoComplete="address-level2" value={address.city} onChange={setA('city')} error={addressErrors.city} />
              {address.country === 'US' ? (
                <SelectField label="State" autoComplete="address-level1" value={address.state ?? ''} onChange={setA('state')} error={addressErrors.state}>
                  <option value="">Select</option>
                  {usStates.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </SelectField>
              ) : (
                <TextField label="State / region (optional)" autoComplete="address-level1" value={address.state ?? ''} onChange={setA('state')} error={addressErrors.state} />
              )}
              <TextField label={address.country === 'US' ? 'ZIP code' : 'Postal code'} autoComplete="postal-code" mono value={address.postalCode} onChange={setA('postalCode')} error={addressErrors.postalCode} />
              <SelectField label="Country" autoComplete="country" value={address.country} onChange={setA('country')} error={addressErrors.country}>
                {countries.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </SelectField>
              <TextField className="sm:col-span-2" label="Phone (optional)" type="tel" autoComplete="tel" mono value={address.phone ?? ''} onChange={setA('phone')} error={addressErrors.phone} hint="Only used if the courier needs to reach you." />
            </div>
            <Checkbox checked={saveAddress} onChange={setSaveAddress} label="Save this address to my account" />
            <Button type="submit" size="lg" className="w-full sm:w-auto">
              Continue to payment
            </Button>
          </form>
        ) : null}

        {step === 1 ? (
          <form onSubmit={submitPayment} noValidate className="space-y-5">
            <h2 className="text-lg font-bold tracking-tight">Payment</h2>
            <p className="border border-dashed border-line-strong bg-surface px-3 py-2 font-mono text-[11px] text-muted">
              Test mode: card details are checked in your browser and never sent to the server. Try 4242 4242 4242 4242.
            </p>
            <div className="grid gap-4 sm:grid-cols-4">
              <TextField className="sm:col-span-4" label="Name on card" autoComplete="cc-name" value={payment.cardName} onChange={setP('cardName')} error={paymentErrors.cardName} />
              <TextField className="sm:col-span-4" label="Card number" inputMode="numeric" autoComplete="cc-number" mono placeholder="1234 5678 9012 3456" value={payment.cardNumber} onChange={setP('cardNumber', formatCardNumber)} error={paymentErrors.cardNumber} />
              <TextField className="sm:col-span-2" label="Expiry" inputMode="numeric" autoComplete="cc-exp" mono placeholder="MM/YY" value={payment.expiry} onChange={setP('expiry', formatExpiry)} error={paymentErrors.expiry} />
              <TextField className="sm:col-span-2" label="CVC" inputMode="numeric" autoComplete="cc-csc" mono placeholder="123" maxLength={4} value={payment.cvc} onChange={setP('cvc', (v) => v.replace(/\D/g, ''))} error={paymentErrors.cvc} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="submit" size="lg">
                Review order
              </Button>
              <Button variant="ghost" size="lg" onClick={() => setStep(0)}>
                Back
              </Button>
            </div>
          </form>
        ) : null}

        {step === 2 && parsedAddress ? (
          <div className="space-y-6">
            <h2 className="text-lg font-bold tracking-tight">Review your order</h2>
            <div className="grid gap-px border border-line bg-line sm:grid-cols-2">
              <div className="bg-surface p-4 text-sm">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Ship to</p>
                  <button type="button" className="text-xs font-semibold underline underline-offset-2" onClick={() => setStep(0)}>
                    Edit
                  </button>
                </div>
                <p className="mt-2 font-semibold">{parsedAddress.fullName}</p>
                <p className="text-muted">
                  {parsedAddress.line1}
                  {parsedAddress.line2 ? `, ${parsedAddress.line2}` : ''}
                </p>
                <p className="text-muted">
                  {parsedAddress.city}
                  {parsedAddress.state ? `, ${parsedAddress.state}` : ''} {parsedAddress.postalCode} · {parsedAddress.country}
                </p>
              </div>
              <div className="bg-surface p-4 text-sm">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Payment</p>
                  <button type="button" className="text-xs font-semibold underline underline-offset-2" onClick={() => setStep(1)}>
                    Edit
                  </button>
                </div>
                <p className="mt-2 font-mono">•••• {cardLast4}</p>
                <p className="text-muted">{payment.cardName}</p>
              </div>
            </div>
            <ul className="divide-y divide-line border border-line bg-surface">
              {cart.data?.items.map((l) => (
                <li key={l.id} className={cn('flex items-center justify-between gap-4 px-4 py-3 text-sm', (!l.isAvailable || conflicts.has(l.variantId)) && 'bg-accent/5 shadow-[inset_3px_0_0_var(--color-accent)]')}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{l.title}</span>
                    <span className={cn('font-mono text-[11px]', l.isAvailable ? 'text-muted' : 'font-medium text-accent')}>
                      US {fmtSize(l.sizeUs)} · Qty {l.quantity}
                      {!l.isAvailable ? (l.availableQuantity === 0 ? ' · sold out' : ` · only ${l.availableQuantity} left`) : null}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatPrice(l.lineTotalCents)}</span>
                </li>
              ))}
            </ul>
            {cart.data ? (
              <StockConflictPanel
                problems={[...conflicts.values()].filter((p) => cart.data!.items.some((l) => l.variantId === p.variantId && !l.isAvailable))}
                lines={cart.data.items}
              />
            ) : null}
            {placeError ? <ErrorState error={placeError} title={placeError instanceof ApiError && placeError.status === 409 ? 'Your order could not be placed as it is' : 'Could not place your order'} /> : null}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button variant="primary" size="lg" loading={placing} disabled={blocked} onClick={place} className="sm:min-w-64">
                Place order
              </Button>
              <p className="text-xs text-muted">Your pairs are reserved for 10 minutes once you place the order.</p>
            </div>
            {blocked ? <p className="text-sm text-accent">Some items are no longer available in that quantity. Update your cart to continue.</p> : null}
          </div>
        ) : null}
      </div>
      <Summary step={step} />
    </div>
  );
}

function Confirmation({ placed }: { placed: Placed }) {
  const { order, payment } = placed.result;
  const mode = useApiMode();
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 md:px-6">
      <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Order {shortId(order.id)}</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tightest md:text-4xl">Thanks, your order is in.</h1>
      <p className="mt-2 text-sm text-muted">
        We've reserved your pairs. You'll get updates as the order moves through authentication and shipping.
      </p>
      <div className="mt-8 border border-line bg-surface p-5">
        <OrderTimeline order={order} />
      </div>
      {mode.data?.kind === 'api' && payment?.devMode ? (
        <p className="mt-3 border border-dashed border-line-strong px-3 py-2 font-mono text-[11px] text-muted">
          Stripe isn't configured on this server, so the order stays pending until a payment webhook is sent. See the backend README.
        </p>
      ) : null}
      <div className="mt-6 border border-line bg-surface">
        <ul className="divide-y divide-line">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.productTitle}</span>
                <span className="font-mono text-[11px] text-muted">
                  {i.sku} · US {fmtSize(i.sizeUs)} · Qty {i.quantity}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{formatPrice(i.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1.5 border-t border-line p-5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Subtotal</dt>
            <dd className="tabular-nums">{formatPrice(order.subtotalCents)}</dd>
          </div>
          {placed.discountCents ? (
            <div className="flex justify-between">
              <dt className="text-muted">
                Promo <span className="font-mono text-xs">{placed.promoCode}</span>
              </dt>
              <dd className="tabular-nums text-accent">−{formatPrice(placed.discountCents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between">
            <dt className="text-muted">Shipping</dt>
            <dd className="tabular-nums">{placed.shippingCents === 0 ? 'Free' : formatPrice(placed.shippingCents)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-3 text-base font-bold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatPrice(placed.totalCents)}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-8 flex gap-3">
        <Link to="/account" className="inline-flex h-11 items-center bg-ink px-5 text-sm font-semibold text-white hover:bg-[#2a2a2a]">
          Track order
        </Link>
        <Link to="/shop" className="inline-flex h-11 items-center border border-line bg-surface px-5 text-sm font-semibold hover:border-ink">
          Keep shopping
        </Link>
      </div>
    </div>
  );
}
