import { useApiMode } from '@/lib/queries';

/** Tells developers (and testers) when the store is running on demo data. */
export function ModeBanner() {
  const { data } = useApiMode();
  if (!data || data.kind === 'api') return null;
  const text =
    data.reason === 'unreachable'
      ? `Can't reach the API at ${data.apiUrl}. Showing demo data; carts and orders stay in this browser.`
      : 'Demo mode: showing sample data. Carts, accounts and orders are stored in this browser only.';
  return (
    <div role="status" className="border-b border-line bg-studio">
      <p className="mx-auto max-w-[1440px] px-6 py-1.5 text-center font-mono text-[11px] text-muted">{text}</p>
    </div>
  );
}
