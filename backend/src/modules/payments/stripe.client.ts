import Stripe from 'stripe';
import { env, stripeEnabled } from '../../config/env.js';

/** Null in local dev test mode (no Stripe keys configured). */
export const stripe: Stripe | null = stripeEnabled ? new Stripe(env.STRIPE_SECRET_KEY!) : null;

export type PaymentInfo = {
  provider: 'stripe' | 'dev';
  paymentIntentId: string;
  clientSecret: string | null;
  devMode: boolean;
  /** Present in dev mode: how to simulate the success webhook locally. */
  devInstructions?: string;
};

const devPaymentIntentId = (orderId: string) => `pi_dev_${orderId.replaceAll('-', '')}`;

/**
 * Create (or re-fetch) the PaymentIntent for an order. Uses the order id as the Stripe
 * idempotency key, so retries after a timeout never create a second intent.
 */
export async function ensurePaymentIntent(order: {
  id: string;
  totalCents: number;
  currency: string;
  userId: string;
  paymentIntentId: string | null;
}): Promise<PaymentInfo> {
  if (!stripe) {
    const paymentIntentId = order.paymentIntentId ?? devPaymentIntentId(order.id);
    return {
      provider: 'dev',
      paymentIntentId,
      clientSecret: null,
      devMode: true,
      devInstructions:
        `Stripe is not configured. Simulate payment with: POST /api/webhooks/stripe ` +
        `{"id":"evt_<unique>","type":"payment_intent.succeeded","data":{"object":{"id":"${paymentIntentId}",` +
        `"amount_received":${order.totalCents},"currency":"${order.currency}","metadata":{"orderId":"${order.id}"}}}}`,
    };
  }

  const intent = order.paymentIntentId
    ? await stripe.paymentIntents.retrieve(order.paymentIntentId)
    : await stripe.paymentIntents.create(
        {
          amount: order.totalCents,
          currency: order.currency,
          automatic_payment_methods: { enabled: true },
          metadata: { orderId: order.id, userId: order.userId },
        },
        { idempotencyKey: `order-${order.id}` },
      );
  return { provider: 'stripe', paymentIntentId: intent.id, clientSecret: intent.client_secret, devMode: false };
}
