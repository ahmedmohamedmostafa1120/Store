import { Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { errorMessage } from '@/lib/api';
import { formatPrice } from '@/lib/format';
import { fmtSize } from '@/lib/sizes';
import { resolveImage } from '@/lib/sneaker-art';
import type { CartLine } from '@/lib/types';
import { useRemoveCartItem, useUpdateCartItem } from './cart';

/** Shared by the cart drawer and checkout. The backend has no silhouette on cart lines, so renders use the title. */
export function CartLineItem({ line, onNavigate, compact }: { line: CartLine; onNavigate?: () => void; compact?: boolean }) {
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const img = resolveImage(line.image ? { url: line.image, alt: line.title } : null, { colorway: line.colorway, silhouette: line.title, title: line.title });
  const max = Math.min(10, Math.max(line.availableQuantity, 1));
  const error = update.error ?? remove.error;

  return (
    <li className="flex gap-4 py-4">
      <Link to={`/product/${line.slug}`} onClick={onNavigate} className="shrink-0">
        <img src={img.src} alt={img.alt} className="aspect-[4/3] w-24 border border-line bg-studio object-contain" />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <Link to={`/product/${line.slug}`} onClick={onNavigate} className="line-clamp-2 text-sm font-semibold leading-snug hover:underline">
            {line.title}
          </Link>
          <span className="shrink-0 text-sm font-bold tabular-nums">{formatPrice(line.lineTotalCents)}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted">{line.colorway}</p>
        <p className="mt-1 font-mono text-[11px] text-ink">
          US {fmtSize(line.sizeUs)} · EU {fmtSize(line.sizeEu)}
          {line.quantity > 1 ? <span className="text-subtle"> · {formatPrice(line.unitPriceCents)} each</span> : null}
        </p>
        {!line.isAvailable ? (
          <p className="mt-1 text-xs font-semibold text-accent">{line.availableQuantity === 0 ? 'Sold out. Remove to check out.' : `Only ${line.availableQuantity} left. Lower the quantity.`}</p>
        ) : line.availableQuantity <= 2 ? (
          <p className="mt-1 font-mono text-[11px] text-accent">Only {line.availableQuantity} left</p>
        ) : null}
        {!compact ? (
          <div className="mt-2.5 flex items-center justify-between">
            <QuantityStepper value={line.quantity} max={max} onChange={(quantity) => update.mutate({ itemId: line.id, quantity })} />
            <button type="button" onClick={() => remove.mutate({ itemId: line.id })} className="flex items-center gap-1 text-xs text-muted hover:text-ink" aria-label={`Remove ${line.title}`}>
              <Trash2 size={14} strokeWidth={1.5} /> Remove
            </button>
          </div>
        ) : (
          <p className="mt-1 font-mono text-[11px] text-subtle">Qty {line.quantity}</p>
        )}
        {error ? <p className="mt-1 text-xs text-accent" role="alert">{errorMessage(error)}</p> : null}
      </div>
    </li>
  );
}
