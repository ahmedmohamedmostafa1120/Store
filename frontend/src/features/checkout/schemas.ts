import { z } from 'zod';

/** Mirrors the backend's shippingAddressSchema, plus stricter US rules for a better first-pass UX. */
export const shippingSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Enter the recipient’s full name').max(120),
    line1: z.string().trim().min(1, 'Enter a street address').max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1, 'Enter a city').max(100),
    state: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().min(2, 'Enter a postal code').max(20),
    country: z
      .string()
      .trim()
      .length(2, 'Choose a country')
      .transform((c) => c.toUpperCase()),
    phone: z
      .string()
      .trim()
      .max(32)
      .regex(/^[+()\d\s.-]*$/, 'Use digits, spaces and + ( ) - only')
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.country === 'US') {
      if (!v.state) ctx.addIssue({ code: 'custom', path: ['state'], message: 'Choose a state' });
      if (!/^\d{5}(-\d{4})?$/.test(v.postalCode)) ctx.addIssue({ code: 'custom', path: ['postalCode'], message: 'Use a 5-digit ZIP code' });
    }
  });

export type ShippingForm = z.input<typeof shippingSchema>;

export function luhn(digits: string) {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export const paymentSchema = z.object({
  cardName: z.string().trim().min(2, 'Enter the name on the card').max(120),
  cardNumber: z
    .string()
    .transform((s) => s.replace(/\s+/g, ''))
    .pipe(
      z
        .string()
        .regex(/^\d{13,19}$/, 'Enter a valid card number')
        .refine(luhn, 'That card number doesn’t look right'),
    ),
  expiry: z
    .string()
    .trim()
    .regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Use MM/YY')
    .refine((v) => {
      const [mm, yy] = v.split('/').map(Number);
      const end = new Date(2000 + yy!, mm!, 1); // first day of the following month
      return end > new Date();
    }, 'This card has expired'),
  cvc: z.string().trim().regex(/^\d{3,4}$/, '3 or 4 digits'),
});

export type PaymentForm = z.input<typeof paymentSchema>;

export const passwordSchema = z
  .string()
  .min(8, 'At least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include a letter')
  .regex(/\d/, 'Include a number');

export const loginSchema = z.object({ email: z.email('Enter a valid email'), password: z.string().min(1, 'Enter your password') });
export const registerSchema = z.object({ email: z.email('Enter a valid email'), password: passwordSchema });

/** Flatten a ZodError into { field: firstMessage }. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_');
    out[key] ??= issue.message;
  }
  return out;
}

export function formatCardNumber(v: string) {
  return v
    .replace(/\D/g, '')
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatExpiry(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
}
