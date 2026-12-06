const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** $180 for whole dollars, $179.50 otherwise. */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? usd.format(cents / 100) : usdCents.format(cents / 100);
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  return new Intl.DateTimeFormat('en-US', opts).format(d);
}

export const releaseYear = (iso: string) => iso.slice(0, 4);

export const shortId = (id: string) => id.replace(/-/g, '').slice(0, 8).toUpperCase();

/** Percentage below retail, or 0 when at or above retail. */
export function discountPercent(priceCents: number, retailCents: number): number {
  if (!retailCents || priceCents >= retailCents) return 0;
  return Math.round(((retailCents - priceCents) / retailCents) * 100);
}
