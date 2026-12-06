import { AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useAddToCart, useRemoveCartItem, useUpdateCartItem } from '@/features/cart/cart';
import { stockConflicts } from '@/features/cart/stock-conflicts';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';
import { useProduct } from '@/lib/queries';
import { fmtSize } from '@/lib/sizes';
import type { CartLine } from '@/lib/types';
import type { StockProblem } from '@/types/api';

/**
 * Shown after checkout answered 409 INSUFFICIENT_STOCK. One row per short line, with the
 * product's freshly fetched size run: the size that ran out is outlined in red, sold-out sizes
 * are struck through, and any in-stock size can be swapped in with one tap.
 */
export function StockConflictPanel({ problems, lines }: { problems: StockProblem[]; lines: CartLine[] }) {
  const rows = problems
    .map((p) => ({ problem: p, line: lines.find((l) => l.variantId === p.variantId) }))
    .filter((r): r is { problem: StockProblem; line: CartLine } => !!r.line);
  if (!rows.length) return null;

  return (
    <section role="alert" aria-labelledby="stock-conflict-title" className="border border-accent bg-accent/5">
      <header className="flex items-start gap-3 border-b border-accent/30 px-4 py-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div>
          <h2 id="stock-conflict-title" className="text-sm font-bold">
            {rows.length === 1 ? 'A size in your cart just sold out' : `${rows.length} sizes in your cart just sold out`}
          </h2>
          <p className="mt-0.5 text-xs text-muted">Someone checked out first. Stock below is live. Pick another size, lower the quantity or remove the pair, then place your order again.</p>
        </div>
      </header>
      <ul className="divide-y divide-accent/20">
        {rows.map((r) => (
          <ConflictRow key={r.line.id} line={r.line} problem={r.problem} />
        ))}
      </ul>
    </section>
  );
}

function ConflictRow({ line, problem }: { line: CartLine; problem: StockProblem }) {
  const product = useProduct(line.slug);
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const add = useAddToCart();
  const [busy, setBusy] = useState(false);
  // The refetched cart line is the freshest number; fall back to the 409's.
  const available = Math.min(line.availableQuantity, problem.available);
  const error = update.error ?? remove.error ?? add.error;
  const resolved = () => stockConflicts.clear([line.variantId]);

  const swapTo = async (variantId: string, quantity: number) => {
    setBusy(true);
    try {
      await add.mutateAsync({ variantId, quantity });
      await remove.mutateAsync({ itemId: line.id });
      resolved();
    } finally {
      setBusy(false);
    }
  };

  const variants = [...(product.data?.variants ?? [])].sort((a, b) => a.sizeUs - b.sizeUs);

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">
          <span className="block truncate">{line.title}</span>
        </p>
        <p className="font-mono text-[11px] text-accent">
          US {fmtSize(line.sizeUs)}:{' '}
          {problem.reason === 'unavailable' || problem.reason === 'not_found'
            ? 'no longer sold'
            : available === 0
              ? `sold out (you wanted ${problem.requested})`
              : `only ${available} left (you wanted ${problem.requested})`}
        </p>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label={`Sizes for ${line.title}`}>
        {product.isPending
          ? Array.from({ length: 8 }, (_, i) => <span key={i} className="h-9 w-12 animate-pulse bg-studio" />)
          : variants.map((v) => {
              const isConflict = v.id === line.variantId;
              const takeable = v.inStock && !isConflict;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={!takeable || busy}
                  onClick={() => swapTo(v.id, Math.min(problem.requested, v.availableQuantity))}
                  title={isConflict ? 'This size ran out' : v.inStock ? `Switch to US ${fmtSize(v.sizeUs)} · ${formatPrice(v.priceCents)}` : 'Sold out'}
                  aria-label={`US ${fmtSize(v.sizeUs)}, ${isConflict ? 'ran out' : v.inStock ? `${v.availableQuantity} available, switch to this size` : 'sold out'}`}
                  className={cn(
                    'flex h-9 min-w-12 flex-col items-center justify-center border px-1.5 font-mono text-[11px] leading-none',
                    isConflict && 'border-2 border-accent bg-accent/10 text-accent',
                    !isConflict && v.inStock && 'border-line bg-surface hover:border-ink',
                    !isConflict && !v.inStock && 'cursor-not-allowed border-line bg-paper text-line-strong line-through',
                  )}
                >
                  {fmtSize(v.sizeUs)}
                  {isConflict ? <span className="mt-0.5 text-[9px] no-underline">{available ? `${available} left` : 'gone'}</span> : null}
                </button>
              );
            })}
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        {available > 0 ? (
          <Button
            size="sm"
            variant="outline"
            loading={update.isPending}
            disabled={busy}
            onClick={() => update.mutate({ itemId: line.id, quantity: available }, { onSuccess: resolved })}
          >
            Keep {available}
          </Button>
        ) : null}
        <Button size="sm" variant="outline" loading={remove.isPending && !busy} disabled={busy} onClick={() => remove.mutate({ itemId: line.id }, { onSuccess: resolved })}>
          Remove
        </Button>
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-accent" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
    </li>
  );
}
