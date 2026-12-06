import { errorMessage } from '@/lib/api';
import { Button } from './Button';

export function ErrorState({ error, onRetry, title = 'Could not load this' }: { error: unknown; onRetry?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border border-line bg-surface p-6">
      <p className="text-sm font-semibold">{title}</p>
      <p className="font-mono text-xs text-muted">{errorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
