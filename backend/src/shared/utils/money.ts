import { env } from '../../config/env.js';

export function shippingFor(subtotalCents: number): number {
  if (subtotalCents === 0) return 0;
  return subtotalCents >= env.FREE_SHIPPING_THRESHOLD_CENTS ? 0 : env.SHIPPING_FLAT_CENTS;
}

/** DECIMAL columns come back from mysql2 as strings ("10.5"). */
export const toSize = (v: string | number): number => Number(v);
