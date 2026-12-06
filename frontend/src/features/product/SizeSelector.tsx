import { cn } from '@/lib/cn';
import { formatPrice } from '@/lib/format';
import { convertSize, sizeSystems, type SizeSystem } from '@/lib/sizes';
import type { ProductVariant } from '@/lib/types';

type Props = {
  variants: ProductVariant[];
  retailCents: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  system: SizeSystem;
  onSystem: (s: SizeSystem) => void;
  savedSizes: number[];
  /** Variants that just lost a stock race (409): outlined in red with a "just sold" note. */
  flaggedIds?: ReadonlyMap<string, unknown>;
};

/** Size grid with live price and stock per size; US/UK/EU/CM switch. */
export function SizeSelector({ variants, retailCents, selectedId, onSelect, system, onSystem, savedSizes, flaggedIds }: Props) {
  const sorted = [...variants].sort((a, b) => a.sizeUs - b.sizeUs);
  const hasPriceSpread = new Set(sorted.filter((v) => v.inStock).map((v) => v.priceCents)).size > 1;

  return (
    <fieldset>
      <div className="flex items-center justify-between">
        <legend className="text-xs font-bold uppercase tracking-wider">Select size</legend>
        <div className="flex border border-line" role="radiogroup" aria-label="Size system">
          {sizeSystems.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={system === s}
              onClick={() => onSystem(s)}
              className={cn('h-7 w-10 font-mono text-[11px]', system === s ? 'bg-ink text-white' : 'hover:bg-studio')}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-5" role="radiogroup" aria-label="Sizes">
        {sorted.map((v) => {
          const selected = v.id === selectedId;
          const low = v.inStock && v.availableQuantity <= 2;
          const under = v.inStock && v.priceCents < retailCents;
          const mine = savedSizes.includes(v.sizeUs);
          const flagged = flaggedIds?.has(v.id) ?? false;
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!v.inStock}
              onClick={() => onSelect(v.id)}
              aria-label={`${system} ${convertSize(v.sizeUs, system, v.sizeEu)}, ${v.inStock ? `${formatPrice(v.priceCents)}${low ? `, only ${v.availableQuantity} left` : ''}` : flagged ? 'just sold out' : 'sold out'}`}
              className={cn(
                'relative flex h-16 flex-col items-center justify-center border transition-colors',
                selected ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-ink',
                !v.inStock && 'cursor-not-allowed bg-paper text-line-strong hover:border-line',
                flagged && 'border-2 border-accent',
                flagged && !v.inStock && 'bg-accent/5 text-accent/60 hover:border-accent',
              )}
            >
              <span className={cn('font-mono text-sm font-medium', !v.inStock && 'line-through')}>{convertSize(v.sizeUs, system, v.sizeEu)}</span>
              <span className={cn('mt-0.5 font-mono text-[10px]', selected ? 'text-white/75' : under ? 'text-accent' : 'text-subtle')}>
                {v.inStock ? (hasPriceSpread || under ? formatPrice(v.priceCents) : low ? `${v.availableQuantity} left` : ' ') : 'Sold out'}
              </span>
              {low ? <span className={cn('absolute right-1 top-1 h-1.5 w-1.5', selected ? 'bg-white' : 'bg-accent')} aria-hidden /> : null}
              {mine ? <span className={cn('absolute left-1 top-0.5 font-mono text-[9px]', selected ? 'text-white/75' : 'text-subtle')} aria-hidden>★</span> : null}
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex items-center gap-3 font-mono text-[10px] text-subtle">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 bg-accent" /> 2 or fewer left
        </span>
        {savedSizes.length ? <span>★ Your saved size</span> : null}
        <span>Men's sizing</span>
      </p>
    </fieldset>
  );
}
