import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'dark' | 'outline' | 'ghost' | 'link';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  // The accent is reserved for primary CTAs, sale tags and low-stock alerts.
  primary: 'bg-accent text-white hover:bg-accent-dark disabled:bg-line disabled:text-subtle',
  dark: 'bg-ink text-white hover:bg-[#2a2a2a] disabled:bg-[#9a9a9a]',
  outline: 'border border-ink bg-surface text-ink hover:bg-ink hover:text-white disabled:border-line disabled:text-subtle disabled:hover:bg-surface',
  ghost: 'text-ink hover:bg-studio disabled:text-subtle',
  link: 'text-ink underline underline-offset-4 decoration-1 hover:decoration-2 px-0 h-auto',
};

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-sm',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; block?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'dark', size = 'md', loading, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 font-semibold tracking-tight transition-colors disabled:cursor-not-allowed',
        variants[variant],
        variant !== 'link' && sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <span className="h-3.5 w-3.5 animate-spin border-2 border-current border-r-transparent" aria-hidden /> : null}
      {children}
    </button>
  );
});
