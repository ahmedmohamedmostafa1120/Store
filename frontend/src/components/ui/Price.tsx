import { cn } from '@/lib/cn';
import { discountPercent, formatPrice } from '@/lib/format';

/** Price with retail strike-through and a % off tag when listed under retail. */
export function Price({ cents, retailCents, size = 'md', showTag = true, className }: { cents: number; retailCents?: number; size?: 'sm' | 'md' | 'lg' | 'xl'; showTag?: boolean; className?: string }) {
  const off = retailCents ? discountPercent(cents, retailCents) : 0;
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-2 gap-y-1', className)}>
      <span
        className={cn(
          'font-bold tabular-nums tracking-tight',
          size === 'sm' && 'text-sm',
          size === 'md' && 'text-base',
          size === 'lg' && 'text-2xl tracking-tighter',
          size === 'xl' && 'text-3xl tracking-tightest',
          off > 0 && 'text-accent',
        )}
      >
        {formatPrice(cents)}
      </span>
      {off > 0 ? (
        <>
          <span className={cn('tabular-nums text-subtle line-through', size === 'sm' ? 'text-xs' : 'text-sm')}>{formatPrice(retailCents!)}</span>
          {showTag ? <span className="bg-accent px-1 font-mono text-[10px] font-medium leading-4 text-white">-{off}%</span> : null}
        </>
      ) : null}
    </span>
  );
}
