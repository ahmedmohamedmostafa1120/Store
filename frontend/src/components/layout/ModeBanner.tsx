import { useApiMode } from '@/lib/queries';

/** Tells developers (and testers) when the store is on demo data or can't reach the backend. */
export function ModeBanner() {
  const { data } = useApiMode();
  if (!data || (data.kind === 'api' && data.reachable)) return null;
  const down = data.kind === 'api';
  const text = down
    ? `Can't reach the API${data.apiUrl ? ` at ${data.apiUrl}` : ' through the dev proxy'}. Start the backend (cd backend && npm run dev, port 4000), then reload.`
    : 'Demo mode: showing sample data. Carts, accounts and orders are stored in this browser only.';
  return (
    <div role={down ? 'alert' : 'status'} className={down ? 'border-b border-accent bg-accent/10' : 'border-b border-line bg-studio'}>
      <p className="mx-auto max-w-[1440px] px-6 py-1.5 text-center font-mono text-[11px] text-muted">{text}</p>
    </div>
  );
}
