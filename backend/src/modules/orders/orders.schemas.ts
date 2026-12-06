import { z } from 'zod';
import { orderStatuses } from '../../db/schema.js';

const addressShape = {
  fullName: z.string(),
  line1: z.string(),
  line2: z.string().optional(),
  city: z.string(),
  state: z.string().optional(),
  postalCode: z.string(),
  country: z.string(),
  phone: z.string().optional(),
};
/** Response shape (no transforms: response schemas are used for serialization). */
export const shippingAddressOutput = z.object(addressShape).meta({ id: 'ShippingAddress' });

export const shippingAddressSchema = z
  .object({
    fullName: z.string().trim().min(1).max(120),
    line1: z.string().trim().min(1).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(1).max(100),
    state: z.string().trim().max(100).optional(),
    postalCode: z.string().trim().min(2).max(20),
    country: z
      .string()
      .trim()
      .length(2)
      .transform((c) => c.toUpperCase())
      .describe('ISO 3166-1 alpha-2'),
    phone: z.string().trim().max(32).optional(),
  });

export const checkoutBody = z.object({
  shippingAddress: shippingAddressSchema,
  items: z
    .array(z.object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(10) }))
    .min(1)
    .max(50)
    .optional()
    .describe("Items to buy. Omit to check out the user's cart."),
});

export const idempotencyHeaders = z.object({
  'idempotency-key': z
    .string()
    .min(8)
    .max(128)
    .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency-Key may contain only letters, digits and . _ : -')
    .describe('Unique per checkout attempt (a UUID is ideal). Retries with the same key return the original order.'),
});

export const orderItemSchema = z.object({
  id: z.string(),
  productId: z.string(),
  variantId: z.string(),
  productTitle: z.string(),
  sku: z.string(),
  sizeUs: z.number(),
  quantity: z.number().int(),
  unitPriceCents: z.number().int(),
  lineTotalCents: z.number().int(),
});

export const orderSchema = z
  .object({
    id: z.string(),
    userId: z.string(),
    status: z.enum(orderStatuses),
    subtotalCents: z.number().int(),
    shippingCents: z.number().int(),
    totalCents: z.number().int(),
    currency: z.string(),
    shippingAddress: shippingAddressOutput,
    items: z.array(orderItemSchema),
    paymentIntentId: z.string().nullable(),
    reservationExpiresAt: z.string().nullable(),
    paidAt: z.string().nullable(),
    cancelledAt: z.string().nullable(),
    cancelReason: z.string().nullable(),
    createdAt: z.string(),
  })
  .meta({ id: 'Order' });

export const paymentSchema = z
  .object({
    provider: z.enum(['stripe', 'dev']),
    paymentIntentId: z.string(),
    clientSecret: z.string().nullable(),
    devMode: z.boolean(),
    devInstructions: z.string().optional(),
  })
  .meta({ id: 'Payment' });

export const checkoutResponse = z
  .object({ order: orderSchema, payment: paymentSchema.nullable(), replayed: z.boolean() })
  .meta({ id: 'CheckoutResponse' });

export const listOrdersQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(orderStatuses).optional(),
});

export const orderListResponse = z.object({
  items: z.array(orderSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

export const orderIdParams = z.object({ id: z.uuid() });

export const updateStatusBody = z.object({
  status: z.enum(['authenticating', 'shipped', 'delivered', 'cancelled']),
  reason: z.string().max(255).optional(),
});
