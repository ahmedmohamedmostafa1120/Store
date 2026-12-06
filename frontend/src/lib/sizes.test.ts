import { describe, expect, it } from 'vitest';
import { convertSize } from './sizes';
import { luhn, paymentSchema, shippingSchema } from '../features/checkout/schemas';

describe('sizes', () => {
  it('converts men\'s US sizes', () => {
    expect(convertSize(10, 'UK')).toBe('9');
    expect(convertSize(10, 'EU')).toBe('44');
    expect(convertSize(9.5, 'CM')).toBe('27.5');
    expect(convertSize(10, 'EU', 44.5)).toBe('44.5');
  });
});

describe('checkout validation', () => {
  it('requires a state and 5-digit ZIP for US addresses', () => {
    const r = shippingSchema.safeParse({ fullName: 'A', line1: '1 Main', city: 'NYC', postalCode: '123', country: 'us' });
    expect(r.success).toBe(false);
    const ok = shippingSchema.safeParse({ fullName: 'A', line1: '1 Main', city: 'NYC', state: 'NY', postalCode: '10012', country: 'us' });
    expect(ok.success && ok.data.country).toBe('US');
  });

  it('checks card numbers with Luhn and rejects expired cards', () => {
    expect(luhn('4242424242424242')).toBe(true);
    expect(luhn('4242424242424241')).toBe(false);
    expect(paymentSchema.safeParse({ cardName: 'A B', cardNumber: '4242 4242 4242 4242', expiry: '12/99', cvc: '123' }).success).toBe(true);
    expect(paymentSchema.safeParse({ cardName: 'A B', cardNumber: '4242 4242 4242 4242', expiry: '01/20', cvc: '123' }).success).toBe(false);
  });
});
