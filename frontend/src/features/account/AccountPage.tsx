import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Package, Pencil, Ruler, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Checkbox, SelectField, TextField } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { countries, usStates } from '@/features/checkout/regions';
import { fieldErrors, shippingSchema, type ShippingForm } from '@/features/checkout/schemas';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatPrice, shortId } from '@/lib/format';
import { qk } from '@/lib/queries';
import { convertSize, fmtSize, sizeSystems, US_SIZE_RUN } from '@/lib/sizes';
import type { Order } from '@/lib/types';
import { useLogout, useSession } from './auth';
import { AuthForm } from './AuthForm';
import { OrderTimeline, statusLabel } from './OrderTimeline';
import { useSavedAddresses, useSavedSizes, useSizeSystem, type SavedAddress } from './preferences';

const tabs = [
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'sizes', label: 'Saved sizes', icon: Ruler },
  { id: 'addresses', label: 'Addresses', icon: MapPin },
] as const;
type Tab = (typeof tabs)[number]['id'];

export function AccountPage() {
  const session = useSession();
  const logout = useLogout();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (tabs.find((t) => t.id === params.get('tab'))?.id ?? 'orders') as Tab;

  if (session.isPending) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-10 md:px-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-8 h-96 w-full" />
      </div>
    );
  }

  if (!session.data) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <h1 className="mb-6 text-3xl font-extrabold tracking-tightest">Your account</h1>
        <AuthForm intro="Track orders, save your sizes and keep addresses on file." />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-10 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line py-8">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Signed in as</p>
          <h1 className="mt-1 break-all text-2xl font-extrabold tracking-tightest md:text-3xl">{session.data.email}</h1>
        </div>
        <Button variant="outline" size="sm" loading={logout.isPending} onClick={() => logout.mutate()}>
          Sign out
        </Button>
      </div>

      <div className="grid gap-8 pt-8 md:grid-cols-[220px_1fr]">
        <nav aria-label="Account sections" className="flex gap-1 overflow-x-auto md:flex-col">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams(t.id === 'orders' ? {} : { tab: t.id })}
              aria-current={tab === t.id ? 'page' : undefined}
              className={cn('flex h-10 shrink-0 items-center gap-2.5 border px-3 text-sm font-medium', tab === t.id ? 'border-ink bg-surface' : 'border-transparent text-muted hover:text-ink')}
            >
              <t.icon size={16} strokeWidth={1.5} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === 'orders' ? <Orders /> : null}
          {tab === 'sizes' ? <SavedSizes /> : null}
          {tab === 'addresses' ? <Addresses /> : null}
        </div>
      </div>
    </div>
  );
}

const active = (o: Order) => o.status !== 'delivered' && o.status !== 'cancelled';

function Orders() {
  const orders = useQuery({
    queryKey: qk.orders,
    queryFn: () => api.listOrders({ pageSize: 50 }),
    // Poll while something is moving through fulfilment.
    refetchInterval: (q) => (q.state.data?.items.some(active) ? 8_000 : false),
  });

  if (orders.isPending) {
    return (
      <div className="space-y-4">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-[260px] w-full" />
        ))}
      </div>
    );
  }
  if (orders.isError) return <ErrorState error={orders.error} onRetry={() => orders.refetch()} title="Could not load your orders" />;
  if (!orders.data.items.length) {
    return (
      <EmptyState
        icon={<Package size={28} strokeWidth={1.25} />}
        title="No orders yet"
        body="When you buy a pair, you can follow it from authentication to your door here."
        action={
          <Link to="/shop" className="inline-flex h-10 items-center bg-ink px-5 text-sm font-semibold text-white">
            Shop sneakers
          </Link>
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      {orders.data.items.map((o) => (
        <OrderCard key={o.id} order={o} />
      ))}
    </div>
  );
}

function OrderCard({ order }: { order: Order }) {
  const qc = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api.cancelOrder(order.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.orders });
      qc.invalidateQueries({ queryKey: ['products'] });
    },
  });
  const a = order.shippingAddress;
  return (
    <article className="border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-mono text-xs font-medium">#{shortId(order.id)}</span>
          <span className="font-mono text-xs text-subtle">{formatDate(order.createdAt)}</span>
          <Badge tone={order.status === 'cancelled' ? 'neutral' : order.status === 'delivered' ? 'ok' : 'dark'}>{statusLabel[order.status]}</Badge>
        </div>
        <span className="text-sm font-bold tabular-nums">{formatPrice(order.totalCents)}</span>
      </header>
      <div className="px-5 py-5">
        <OrderTimeline order={order} />
      </div>
      <div className="grid gap-px border-t border-line bg-line md:grid-cols-[1fr_260px]">
        <ul className="divide-y divide-line bg-surface">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-4 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.productTitle}</span>
                <span className="font-mono text-[11px] text-muted">
                  {i.sku} · US {fmtSize(i.sizeUs)} · Qty {i.quantity}
                </span>
              </span>
              <span className="tabular-nums">{formatPrice(i.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
        <div className="bg-surface px-5 py-3 text-sm">
          <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">Ship to</p>
          <p className="mt-1 font-medium">{a.fullName}</p>
          <p className="text-muted">
            {a.line1}
            {a.line2 ? `, ${a.line2}` : ''}, {a.city}
            {a.state ? `, ${a.state}` : ''} {a.postalCode}
          </p>
          {order.status === 'pending' ? (
            <div className="mt-3">
              <Button variant="link" className="text-xs" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
                {cancel.isPending ? 'Cancelling…' : 'Cancel order'}
              </Button>
              {order.reservationExpiresAt ? <p className="mt-1 font-mono text-[10px] text-subtle">Reserved until {formatDate(order.reservationExpiresAt, { hour: 'numeric', minute: '2-digit' })}</p> : null}
              {cancel.isError ? <p className="mt-1 text-xs text-accent">{errorMessage(cancel.error)}</p> : null}
            </div>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function SavedSizes() {
  const [sizes, setSizes] = useSavedSizes();
  const [system, setSystem] = useSizeSystem();
  return (
    <section className="border border-line bg-surface p-6">
      <h2 className="text-lg font-bold tracking-tight">Saved sizes</h2>
      <p className="mt-1 text-sm text-muted">We'll preselect these on product pages and offer them as a one-tap filter in the shop.</p>

      <div className="mt-6 flex items-center gap-3">
        <span className="text-xs font-bold uppercase tracking-wider">Show sizes in</span>
        <div className="flex border border-line">
          {sizeSystems.map((s) => (
            <button key={s} type="button" onClick={() => setSystem(s)} aria-pressed={system === s} className={cn('h-8 w-11 font-mono text-xs', system === s ? 'bg-ink text-white' : 'hover:bg-studio')}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-5 gap-1.5 sm:grid-cols-7">
        {US_SIZE_RUN.map((s) => {
          const on = sizes.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => setSizes(on ? sizes.filter((x) => x !== s) : [...sizes, s].sort((a, b) => a - b))}
              className={cn('flex h-14 flex-col items-center justify-center border', on ? 'border-ink bg-ink text-white' : 'border-line hover:border-ink')}
            >
              <span className="font-mono text-sm">{convertSize(s, system)}</span>
              {system !== 'US' ? <span className={cn('font-mono text-[10px]', on ? 'text-white/70' : 'text-subtle')}>US {fmtSize(s)}</span> : null}
            </button>
          );
        })}
      </div>
      <p className="mt-4 font-mono text-xs text-muted">{sizes.length ? `Saved: US ${sizes.map(fmtSize).join(', ')}` : 'No sizes saved yet.'}</p>
    </section>
  );
}

const blank: ShippingForm = { fullName: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US', phone: '' };

function Addresses() {
  const [addresses, setAddresses] = useSavedAddresses();
  const [editing, setEditing] = useState<SavedAddress | 'new' | null>(null);

  const setDefault = (id: string) => setAddresses(addresses.map((a) => ({ ...a, isDefault: a.id === id })));
  const remove = (id: string) => {
    const rest = addresses.filter((a) => a.id !== id);
    if (rest.length && !rest.some((a) => a.isDefault)) rest[0] = { ...rest[0]!, isDefault: true };
    setAddresses(rest);
  };

  if (editing) {
    return (
      <AddressForm
        initial={editing === 'new' ? null : editing}
        onCancel={() => setEditing(null)}
        onSave={(a) => {
          setAddresses(
            editing === 'new'
              ? [...addresses.map((x) => (a.isDefault ? { ...x, isDefault: false } : x)), { ...a, isDefault: a.isDefault || addresses.length === 0 }]
              : addresses.map((x) => (x.id === a.id ? a : a.isDefault ? { ...x, isDefault: false } : x)),
          );
          setEditing(null);
        }}
      />
    );
  }

  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-bold tracking-tight">Saved addresses</h2>
        <Button size="sm" onClick={() => setEditing('new')}>
          Add address
        </Button>
      </div>
      {addresses.length === 0 ? (
        <EmptyState icon={<MapPin size={28} strokeWidth={1.25} />} title="No saved addresses" body="Add one now, or save it during checkout." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {addresses.map((a) => (
            <div key={a.id} className={cn('border bg-surface p-4 text-sm', a.isDefault ? 'border-ink' : 'border-line')}>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-subtle">{a.label}</span>
                {a.isDefault ? <Badge tone="dark">Default</Badge> : null}
              </div>
              <p className="mt-2 font-semibold">{a.fullName}</p>
              <p className="text-muted">
                {a.line1}
                {a.line2 ? `, ${a.line2}` : ''}
              </p>
              <p className="text-muted">
                {a.city}
                {a.state ? `, ${a.state}` : ''} {a.postalCode} · {a.country}
              </p>
              {a.phone ? <p className="font-mono text-xs text-muted">{a.phone}</p> : null}
              <div className="mt-3 flex gap-4 text-xs">
                <button type="button" onClick={() => setEditing(a)} className="flex items-center gap-1 font-semibold hover:underline">
                  <Pencil size={12} /> Edit
                </button>
                {!a.isDefault ? (
                  <button type="button" onClick={() => setDefault(a.id)} className="font-semibold hover:underline">
                    Make default
                  </button>
                ) : null}
                <button type="button" onClick={() => remove(a.id)} className="ml-auto flex items-center gap-1 text-muted hover:text-ink">
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AddressForm({ initial, onSave, onCancel }: { initial: SavedAddress | null; onSave: (a: SavedAddress) => void; onCancel: () => void }) {
  const [form, setForm] = useState<ShippingForm>(initial ? { ...blank, ...initial } : blank);
  const [label, setLabel] = useState(initial?.label ?? 'Home');
  const [isDefault, setIsDefault] = useState(initial?.isDefault ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof ShippingForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form
      noValidate
      className="border border-line bg-surface p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const r = shippingSchema.safeParse(form);
        if (!r.success) return setErrors(fieldErrors(r.error));
        onSave({ ...r.data, id: initial?.id ?? crypto.randomUUID(), label: label.trim() || 'Address', isDefault });
      }}
    >
      <h2 className="text-lg font-bold tracking-tight">{initial ? 'Edit address' : 'New address'}</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <TextField label="Label" value={label} onChange={(e) => setLabel(e.target.value)} hint="e.g. Home, Work" />
        <TextField label="Full name" autoComplete="name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} />
        <TextField className="sm:col-span-2" label="Street address" autoComplete="address-line1" value={form.line1} onChange={set('line1')} error={errors.line1} />
        <TextField className="sm:col-span-2" label="Apartment, suite (optional)" value={form.line2 ?? ''} onChange={set('line2')} />
        <TextField label="City" value={form.city} onChange={set('city')} error={errors.city} />
        {form.country === 'US' ? (
          <SelectField label="State" value={form.state ?? ''} onChange={set('state')} error={errors.state}>
            <option value="">Select</option>
            {usStates.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </SelectField>
        ) : (
          <TextField label="State / region (optional)" value={form.state ?? ''} onChange={set('state')} />
        )}
        <TextField label="Postal code" mono value={form.postalCode} onChange={set('postalCode')} error={errors.postalCode} />
        <SelectField label="Country" value={form.country} onChange={set('country')} error={errors.country}>
          {countries.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextField className="sm:col-span-2" label="Phone (optional)" mono value={form.phone ?? ''} onChange={set('phone')} error={errors.phone} />
      </div>
      <div className="mt-4">
        <Checkbox checked={isDefault} onChange={setIsDefault} label="Use as my default address" />
      </div>
      <div className="mt-6 flex gap-2">
        <Button type="submit">Save address</Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
