import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const control =
  'h-11 w-full border bg-surface px-3 text-sm text-ink placeholder:text-subtle outline-none transition-colors focus:border-ink disabled:bg-studio';

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: ReactNode; mono?: boolean };

export const TextField = forwardRef<HTMLInputElement, FieldProps>(function TextField({ label, error, hint, mono, className, id, ...rest }, ref) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-err` : undefined}
        className={cn(control, error ? 'border-accent' : 'border-line', mono && 'font-mono')}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-err`} className="mt-1 text-xs text-accent">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-subtle">{hint}</p>
      ) : null}
    </div>
  );
});

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string };

export const SelectField = forwardRef<HTMLSelectElement, SelectProps>(function SelectField({ label, error, className, id, children, ...rest }, ref) {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={selectId} className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">
          {label}
        </label>
      ) : null}
      <select ref={ref} id={selectId} className={cn(control, 'appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat pr-8', error ? 'border-accent' : 'border-line')} style={{ backgroundImage: chevron }} {...rest}>
        {children}
      </select>
      {error ? <p className="mt-1 text-xs text-accent">{error}</p> : null}
    </div>
  );
});

const chevron = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2 4l4 4 4-4' fill='none' stroke='%23111' stroke-width='1.5'/%3E%3C/svg%3E")`;

export function Checkbox({ checked, onChange, label, count }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; count?: number }) {
  return (
    <label className="group flex cursor-pointer items-center gap-2.5 py-1 text-sm">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink',
          checked ? 'border-ink bg-ink' : 'border-line-strong bg-surface group-hover:border-ink',
        )}
      >
        {checked ? (
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="white" strokeWidth="2">
            <path d="M2.5 6.5l2.5 2.5 4.5-6" />
          </svg>
        ) : null}
      </span>
      <span className="flex-1 truncate">{label}</span>
      {count !== undefined ? <span className="font-mono text-xs text-subtle">{count}</span> : null}
    </label>
  );
}
