import { Minus, Plus } from 'lucide-react';

export function QuantityStepper({ value, onChange, min = 1, max = 10, disabled }: { value: number; onChange: (n: number) => void; min?: number; max?: number; disabled?: boolean }) {
  return (
    <div className="inline-flex h-8 items-stretch border border-line">
      <button type="button" aria-label="Decrease quantity" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} className="w-8 hover:bg-studio disabled:text-line-strong disabled:hover:bg-transparent">
        <Minus size={14} className="mx-auto" />
      </button>
      <span className="flex w-8 items-center justify-center border-x border-line font-mono text-xs" aria-live="polite">
        {value}
      </span>
      <button type="button" aria-label="Increase quantity" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} className="w-8 hover:bg-studio disabled:text-line-strong disabled:hover:bg-transparent">
        <Plus size={14} className="mx-auto" />
      </button>
    </div>
  );
}
