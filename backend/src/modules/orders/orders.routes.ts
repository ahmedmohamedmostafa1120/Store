import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { invalidateCatalog } from '../../shared/cache.js';
import { authenticate, requireAdmin } from '../../shared/middleware/auth.js';
import { rateLimit, rateLimitTiers } from '../../shared/middleware/rate-limit.js';
import { pick } from '../../shared/schemas.js';
import { listOrdersQuery, orderIdParams, orderListResponse, orderSchema, updateStatusBody } from './orders.schemas.js';
import * as service from './orders.service.js';

const viewerOf = (req: FastifyRequest): service.Viewer => ({
  userId: req.authUser!.sub,
  isAdmin: req.authUser!.role === 'admin',
});
const security = [{ bearerAuth: [] }];

export const orderRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', authenticate);
  app.addHook('preHandler', rateLimit(rateLimitTiers.orders));

  app.get(
    '',
    {
      schema: {
        tags: ['Orders'],
        summary: 'List orders',
        description: 'Customers see their own orders; admins see all orders.',
        security,
        querystring: listOrdersQuery,
        response: { 200: orderListResponse, ...pick(400, 401, 429) },
      },
    },
    async (req) => service.listOrders(viewerOf(req), req.query),
  );

  app.get(
    '/:id',
    {
      schema: {
        tags: ['Orders'],
        summary: 'Get an order',
        security,
        params: orderIdParams,
        response: { 200: orderSchema, ...pick(400, 401, 404, 429) },
      },
    },
    async (req) => service.getOrderForViewer(req.params.id, viewerOf(req)),
  );

  app.post(
    '/:id/cancel',
    {
      schema: {
        tags: ['Orders'],
        summary: 'Cancel a pending order and release its reserved stock',
        security,
        params: orderIdParams,
        response: { 200: orderSchema, ...pick(400, 401, 404, 409, 429) },
      },
    },
    async (req) => {
      const { order, stockChanged } = await service.changeStatus(req.params.id, 'cancelled', {
        viewer: viewerOf(req),
        customerCancel: true,
      });
      if (stockChanged) await invalidateCatalog(req.log);
      return order;
    },
  );

  app.patch(
    '/:id/status',
    {
      onRequest: [requireAdmin],
      schema: {
        tags: ['Orders (admin)'],
        summary: 'Advance fulfilment status',
        description: "paid -> authenticating -> shipped -> delivered. Cancelling a paid order returns stock. 'paid' is set only by the payment webhook.",
        security,
        params: orderIdParams,
        body: updateStatusBody,
        response: { 200: orderSchema, ...pick(400, 401, 403, 404, 409, 429) },
      },
    },
    async (req) => {
      const { order, stockChanged } = await service.changeStatus(req.params.id, req.body.status, {
        viewer: viewerOf(req),
        reason: req.body.reason,
      });
      if (stockChanged) await invalidateCatalog(req.log);
      return order;
    },
  );
};
