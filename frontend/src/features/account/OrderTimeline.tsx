import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import type { Order, OrderStatus } from '@/lib/types';

const steps: { status: OrderStatus; label: string; detail: string }[] = [
  { status: 'pending', label: 'Pending', detail: 'Order placed, stock reserved' },
  { status: 'paid', label: 'Paid', detail: 'Payment confirmed' },
  { status: 'authenticating', label: 'Authenticating', detail: 'Inspection at our facility' },
  { status: 'shipped', label: 'Shipped', detail: 'On the way to you' },
  { status: 'delivered', label: 'Delivered', detail: 'Enjoy the pair' },
];

export const statusLabel: Record<OrderStatus, string> = {
  pending: 'Pending',
  paid: 'Paid',
  authenticating: 'Authenticating',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

/** pending → paid → authenticating → shipped → delivered, with cancelled as a terminal branch. */
export function OrderTimeline({ order }: { order: Order }) {
  if (order.status === 'cancelled') {
    return (
      <div className="border border-line bg-paper p-4 text-sm">
        <p className="font-semibold">Cancelled{order.cancelledAt ? ` on ${formatDate(order.cancelledAt)}` : ''}</p>
        {order.cancelReason ? <p className="mt-1 text-muted">{order.cancelReason}</p> : null}
      </div>
    );
  }
  const current = steps.findIndex((s) => s.status === order.status);
  return (
    <ol className="grid grid-cols-5" aria-label={`Order status: ${statusLabel[order.status]}`}>
      {steps.map((s, i) => {
        const done = i < current;
        const active = i === current;
        const time = s.status === 'pending' ? order.createdAt : s.status === 'paid' ? order.paidAt : null;
        return (
          <li key={s.status} className="relative flex flex-col items-start" aria-current={active ? 'step' : undefined}>
            <div className="flex w-full items-center">
              <span
                className={cn(
                  'z-10 flex h-5 w-5 shrink-0 items-center justify-center border',
                  done && 'border-ink bg-ink text-white',
                  active && 'border-ink bg-surface',
                  !done && !active && 'border-line-strong bg-surface',
                )}
              >
                {done ? <Check size={12} strokeWidth={2.5} /> : active ? <span className="h-2 w-2 bg-ink" /> : null}
              </span>
              {i < steps.length - 1 ? <span className={cn('h-px flex-1', i < current ? 'bg-ink' : 'bg-line-strong')} /> : null}
            </div>
            <p className={cn('mt-2 pr-2 text-[11px] font-semibold uppercase tracking-wider md:text-xs', !done && !active && 'text-subtle')}>{s.label}</p>
            <p className="hidden pr-2 text-[11px] text-muted md:block">{active || done ? s.detail : ' '}</p>
            {time && (done || active) ? <p className="mt-0.5 hidden font-mono text-[10px] text-subtle md:block">{formatDate(time, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}
