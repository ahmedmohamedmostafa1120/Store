import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { qk } from '@/lib/queries';
import type { Cart, CartLine } from '@/lib/types';

export const emptyCart: Cart = { id: null, items: [], itemCount: 0, subtotalCents: 0, shippingCents: 0, totalCents: 0, currency: config.currency };

export function shippingFor(subtotalCents: number) {
  if (subtotalCents === 0) return 0;
  return subtotalCents >= config.freeShippingThresholdCents ? 0 : config.flatShippingCents;
}

/** Recompute totals the same way the backend does, for optimistic updates. */
export function withTotals(cart: Cart, items: CartLine[]): Cart {
  const lines = items.map((l) => ({ ...l, lineTotalCents: l.unitPriceCents * l.quantity, isAvailable: l.availableQuantity >= l.quantity }));
  const subtotalCents = lines.reduce((s, l) => s + l.lineTotalCents, 0);
  const shippingCents = shippingFor(subtotalCents);
  return { ...cart, items: lines, itemCount: lines.reduce((s, l) => s + l.quantity, 0), subtotalCents, shippingCents, totalCents: subtotalCents + shippingCents };
}

export const useCart = () => useQuery({ queryKey: qk.cart, queryFn: () => api.getCart(), staleTime: 15_000 });

export function useAddToCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { variantId: string; quantity?: number }) => api.addToCart(v.variantId, v.quantity ?? 1),
    onSuccess: (cart) => qc.setQueryData(qk.cart, cart),
  });
}

/** Optimistic: the line updates instantly, rolls back if the server refuses (e.g. not enough stock). */
function useOptimisticCartMutation<V>(fn: (v: V) => Promise<Cart>, apply: (items: CartLine[], v: V) => CartLine[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onMutate: async (v: V) => {
      await qc.cancelQueries({ queryKey: qk.cart });
      const previous = qc.getQueryData<Cart>(qk.cart);
      if (previous) qc.setQueryData(qk.cart, withTotals(previous, apply(previous.items, v)));
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(qk.cart, ctx.previous);
    },
    onSuccess: (cart) => qc.setQueryData(qk.cart, cart),
    // Several quick taps: only refetch once the last one settles.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['cart-line'] }) <= 1) qc.invalidateQueries({ queryKey: qk.cart });
    },
    mutationKey: ['cart-line'],
  });
}

export const useUpdateCartItem = () =>
  useOptimisticCartMutation(
    (v: { itemId: string; quantity: number }) => api.updateCartItem(v.itemId, v.quantity),
    (items, v) => items.map((l) => (l.id === v.itemId ? { ...l, quantity: v.quantity } : l)),
  );

export const useRemoveCartItem = () =>
  useOptimisticCartMutation(
    (v: { itemId: string }) => api.removeCartItem(v.itemId),
    (items, v) => items.filter((l) => l.id !== v.itemId),
  );
