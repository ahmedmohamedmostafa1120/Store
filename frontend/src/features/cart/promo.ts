import { useStoredState } from '@/lib/storage';

/**
 * Promo codes. The backend has no discount support yet, so codes only apply on mock data;
 * in API mode the input is disabled rather than showing a total the server won't charge.
 */
export type Promo = { code: string; label: string; kind: 'percent' | 'amount' | 'shipping'; value: number; minSubtotalCents?: number };

export const promos: Promo[] = [
  { code: 'SOLE10', label: '10% off your order', kind: 'percent', value: 10 },
  { code: 'WELCOME20', label: '$20 off orders over $150', kind: 'amount', value: 2000, minSubtotalCents: 15000 },
  { code: 'FREESHIP', label: 'Free shipping', kind: 'shipping', value: 0 },
];

export function findPromo(code: string) {
  return promos.find((p) => p.code === code.trim().toUpperCase()) ?? null;
}

export function promoDiscount(promo: Promo | null, subtotalCents: number, shippingCents: number) {
  if (!promo) return { discountCents: 0, shippingCents, eligible: true };
  if (promo.minSubtotalCents && subtotalCents < promo.minSubtotalCents) return { discountCents: 0, shippingCents, eligible: false };
  if (promo.kind === 'percent') return { discountCents: Math.round((subtotalCents * promo.value) / 100), shippingCents, eligible: true };
  if (promo.kind === 'amount') return { discountCents: Math.min(promo.value, subtotalCents), shippingCents, eligible: true };
  return { discountCents: 0, shippingCents: 0, eligible: true };
}

export const useAppliedPromo = () => useStoredState<string | null>('cart:promo', null);
