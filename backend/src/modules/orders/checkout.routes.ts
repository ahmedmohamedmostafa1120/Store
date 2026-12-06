import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AppError, ErrorCode } from '../../shared/errors.js';
import { authenticate, currentUserId } from '../../shared/middleware/auth.js';
import { rateLimit, rateLimitTiers } from '../../shared/middleware/rate-limit.js';
import { errorResponseSchema, pick } from '../../shared/schemas.js';
import { checkout } from './checkout.service.js';
import { checkoutBody, checkoutResponse, idempotencyHeaders } from './orders.schemas.js';

export const checkoutRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', authenticate);
  // Per-user limit: runs after authentication so the user id is known.
  app.addHook('preHandler', rateLimit(rateLimitTiers.checkout));
  // Give a clear error code for a missing header before schema validation runs.
  app.addHook('preValidation', async (req) => {
    if (!req.headers['idempotency-key']) {
      throw new AppError(400, ErrorCode.IDEMPOTENCY_KEY_REQUIRED, 'The Idempotency-Key header is required for checkout');
    }
  });

  app.post(
    '',
    {
      schema: {
        tags: ['Checkout'],
        summary: 'Reserve inventory and create a pending order',
        description:
          'Locks the requested sizes with SELECT ... FOR UPDATE, reserves stock for the reservation window ' +
          '(10 minutes by default) and creates a pending order plus a Stripe PaymentIntent. Requires an ' +
          '`Idempotency-Key` header: retrying with the same key returns the original order (200, `replayed: true`).',
        security: [{ bearerAuth: [] }],
        headers: idempotencyHeaders,
        body: checkoutBody,
        response: { 201: checkoutResponse, 200: checkoutResponse, ...pick(400, 401, 409, 429), 422: errorResponseSchema },
      },
    },
    async (req, reply) => {
      const result = await checkout(
        {
          userId: currentUserId(req),
          idempotencyKey: req.headers['idempotency-key'],
          shippingAddress: req.body.shippingAddress,
          items: req.body.items,
        },
        req.log,
      );
      if (result.replayed) reply.header('idempotent-replayed', 'true');
      return reply.status(result.replayed ? 200 : 201).send(result);
    },
  );
};
