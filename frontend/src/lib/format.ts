import { formatCents } from '@/types/api';

/** $180 for whole dollars, $179.50 otherwise. Prices are always integer cents. */
export const formatPrice = (cents: number): string => formatCents(cents, 'USD');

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
