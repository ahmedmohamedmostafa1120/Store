import { config } from '@/lib/config';
import { formatPrice } from '@/lib/format';

export function FreeShippingBar({ subtotalCents }: { subtotalCents: number }) {
  const threshold = config.freeShippingThresholdCents;
  const pct = Math.min(100, Math.round((subtotalCents / threshold) * 100));
  const remaining = Math.max(0, threshold - subtotalCents);
  return (
    <div>
      <p className="text-xs">
        {remaining === 0 ? (
          <span className="font-semibold">Free shipping unlocked.</span>
        ) : (
          <>
            You're <span className="font-mono font-medium">{formatPrice(remaining)}</span> away from free shipping.
          </>
        )}
      </p>
      <div className="mt-2 h-1 w-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Progress to free shipping">
        <div className="h-full bg-ink transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
