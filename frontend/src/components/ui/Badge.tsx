import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Tone = 'sale' | 'alert' | 'neutral' | 'dark' | 'ok';

const tones: Record<Tone, string> = {
  sale: 'bg-accent text-white',
  alert: 'border border-accent text-accent bg-surface',
  neutral: 'border border-line text-ink bg-surface',
  dark: 'bg-ink text-white',
  ok: 'border border-line text-ok bg-surface',
};

export function Badge({ tone = 'neutral', mono, className, children }: { tone?: Tone; mono?: boolean; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center px-1.5 text-[10px] font-semibold uppercase leading-none tracking-wider',
        mono && 'font-mono font-medium normal-case tracking-normal',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
