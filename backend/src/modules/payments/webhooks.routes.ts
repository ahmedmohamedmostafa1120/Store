import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { env, isProd, stripeEnabled } from '../../config/env.js';
import { AppError, ErrorCode } from '../../shared/errors.js';
import { processPaymentEvent, type PaymentEvent } from './payments.service.js';
import { stripe } from './stripe.client.js';

const devEventSchema = z.object({
  id: z.string().min(1).max(255),
  type: z.string().min(1).max(128),
  data: z.object({
    object: z.object({
      id: z.string().min(1).max(255),
      amount_received: z.number().int().optional(),
      amount: z.number().int().optional(),
      currency: z.string().optional(),
      metadata: z.record(z.string(), z.string()).optional(),
    }),
  }),
});

const webhookResponse = { 200: z.object({ received: z.boolean(), outcome: z.string() }) };

/**
 * Stripe webhooks need the exact raw bytes for signature verification, so this plugin
 * (encapsulated) replaces the JSON parser with a Buffer parser for its routes only.
 */
export const webhookRoutes: FastifyPluginAsync = async (app) => {
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_req, body, done) => done(null, body));

  if (!stripeEnabled) {
    app.log.warn('Stripe keys not set: /api/webhooks/stripe runs in DEV TEST MODE and accepts unsigned events');
  }

  app.post(
    '/stripe',
    {
      schema: {
        tags: ['Webhooks'],
        summary: 'Stripe webhook receiver',
        description:
          'Verifies the `Stripe-Signature` header and processes each event exactly once. On ' +
          '`payment_intent.succeeded` it atomically decrements stock_quantity and reserved_quantity and marks the order paid. ' +
          'When Stripe keys are not configured (local dev), unsigned JSON events are accepted.',
        response: webhookResponse,
      },
    },
    async (req, reply) => {
      const raw = req.body as Buffer | undefined;
      if (!Buffer.isBuffer(raw) || raw.length === 0) throw AppError.badRequest('Expected a JSON body');

      let event: PaymentEvent;
      if (stripe && env.STRIPE_WEBHOOK_SECRET) {
        const signature = req.headers['stripe-signature'];
        if (typeof signature !== 'string') {
          throw new AppError(400, ErrorCode.WEBHOOK_SIGNATURE_INVALID, 'Missing Stripe-Signature header');
        }
        try {
          event = stripe.webhooks.constructEvent(raw, signature, env.STRIPE_WEBHOOK_SECRET) as unknown as PaymentEvent;
        } catch {
          throw new AppError(400, ErrorCode.WEBHOOK_SIGNATURE_INVALID, 'Invalid webhook signature');
        }
      } else {
        if (isProd) throw new AppError(503, ErrorCode.SERVICE_UNAVAILABLE, 'Payments are not configured');
        let json: unknown;
        try {
          json = JSON.parse(raw.toString('utf8'));
        } catch {
          throw AppError.badRequest('Body is not valid JSON');
        }
        event = devEventSchema.parse(json);
      }

      const outcome = await processPaymentEvent(event, req.log);
      req.log.info({ eventId: event.id, type: event.type, outcome }, 'payment webhook processed');
      // Always 200 for events we understood, so Stripe stops retrying.
      return reply.status(200).send({ received: true, outcome });
    },
  );
};
