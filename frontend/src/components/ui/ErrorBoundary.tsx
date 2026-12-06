import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from './Button';

type Props = { children: ReactNode; fallback?: (error: Error, reset: () => void) => ReactNode; resetKey?: unknown };
type State = { error: Error | null };

/** Catches render errors in a subtree so one broken widget never blanks the page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui] render error', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  reset = () => this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(this.state.error, this.reset);
    return <ErrorPanel message={this.state.error.message} onRetry={this.reset} />;
  }
}

export function ErrorPanel({ title = 'Something broke on our side', message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto my-16 max-w-lg border border-line bg-surface p-8">
      <p className="font-mono text-xs uppercase tracking-wider text-accent">Error</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tightest">{title}</h1>
      {message ? <p className="mt-3 break-words font-mono text-xs text-muted">{message}</p> : null}
      <div className="mt-6 flex gap-3">
        {onRetry ? <Button onClick={onRetry}>Try again</Button> : null}
        <Link to="/" className="inline-flex h-10 items-center border border-line px-4 text-sm font-semibold hover:border-ink">
          Back to home
        </Link>
      </div>
    </div>
  );
}

/** Router-level error element (loader errors, 404s, thrown render errors). */
export function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <ErrorPanel title="Page not found" message="That URL doesn't match anything in the store." />;
  }
  const message = error instanceof Error ? error.message : isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : undefined;
  return <ErrorPanel message={message} onRetry={() => window.location.reload()} />;
}
