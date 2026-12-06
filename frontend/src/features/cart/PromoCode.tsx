import { useState } from 'react';
import { useApiMode } from '@/lib/queries';
import { findPromo, useAppliedPromo } from './promo';

export function PromoCode() {
  const [applied, setApplied] = useAppliedPromo();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mode = useApiMode();
  const disabled = mode.data?.kind === 'api';
  const promo = applied ? findPromo(applied) : null;

  if (promo) {
    return (
      <div className="flex items-center justify-between border border-dashed border-ink px-3 py-2 text-xs">
        <span>
          <span className="font-mono font-medium">{promo.code}</span> <span className="text-muted">· {promo.label}</span>
        </span>
        <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setApplied(null)}>
          Remove
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const found = findPromo(code);
        if (!found) return setError('That code is not valid.');
        setApplied(found.code);
        setCode('');
        setError(null);
      }}
    >
      <div className="flex">
        <label htmlFor="promo" className="sr-only">
          Promo code
        </label>
        <input
          id="promo"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError(null);
          }}
          disabled={disabled}
          placeholder={disabled ? "Promo codes aren't available yet" : 'Promo code'}
          className="h-10 min-w-0 flex-1 border border-r-0 border-line bg-surface px-3 font-mono text-xs uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-subtle focus:border-ink disabled:bg-studio"
          aria-invalid={error ? true : undefined}
        />
        <button type="submit" disabled={disabled || !code.trim()} className="h-10 border border-ink px-4 text-xs font-semibold hover:bg-ink hover:text-white disabled:border-line disabled:text-subtle disabled:hover:bg-transparent">
          Apply
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-accent">{error}</p> : null}
    </form>
  );
}
