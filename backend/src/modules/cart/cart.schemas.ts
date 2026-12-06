import { z } from 'zod';

export const addItemBody = z.object({
  variantId: z.uuid(),
  quantity: z.number().int().min(1).max(10).default(1),
});
export const updateItemBody = z.object({ quantity: z.number().int().min(1).max(10) });
export const itemParams = z.object({ itemId: z.uuid() });

export const cartLineSchema = z.object({
  id: z.string(),
  variantId: z.string(),
  productId: z.string(),
  slug: z.string(),
  title: z.string(),
  brand: z.string(),
  colorway: z.string(),
  image: z.string().nullable(),
  sizeUs: z.number(),
  sizeEu: z.number(),
  quantity: z.number().int(),
  unitPriceCents: z.number().int(),
  lineTotalCents: z.number().int(),
  availableQuantity: z.number().int(),
  isAvailable: z.boolean(),
});

export const cartSchema = z
  .object({
    id: z.string().nullable(),
    items: z.array(cartLineSchema),
    itemCount: z.number().int(),
    subtotalCents: z.number().int(),
    shippingCents: z.number().int(),
    totalCents: z.number().int(),
    currency: z.string(),
  })
  .meta({ id: 'Cart' });
