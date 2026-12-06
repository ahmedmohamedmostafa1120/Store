import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { AppError } from '../../shared/errors.js';
import { optionalAuth } from '../../shared/middleware/auth.js';
import { pick } from '../../shared/schemas.js';
import { addItemBody, cartSchema, itemParams, updateItemBody } from './cart.schemas.js';
import * as cart from './cart.service.js';

const security: Record<string, string[]>[] = [{ bearerAuth: [] }, { guestSession: [] }];
const description =
  'Carts belong to the logged-in user (Bearer token) or, for guests, to a signed `guest_session_id` cookie that is set automatically.';

export const cartRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', optionalAuth);

  app.get(
    '',
    { schema: { tags: ['Cart'], summary: 'Get the current cart', description, security, response: { 200: cartSchema, ...pick(401) } } },
    async (req, reply) => {
      const owner = cart.resolveOwner(req, reply, false);
      return cart.getCartView(owner ? await cart.findCartId(owner) : null);
    },
  );

  app.post(
    '/items',
    {
      schema: {
        tags: ['Cart'],
        summary: 'Add a size to the cart',
        description,
        security,
        body: addItemBody,
        response: { 201: cartSchema, ...pick(400, 401, 404, 409) },
      },
    },
    async (req, reply) => {
      const owner = cart.resolveOwner(req, reply, true)!;
      const view = await cart.addItem(owner, req.body.variantId, req.body.quantity);
      return reply.status(201).send(view);
    },
  );

  app.patch(
    '/items/:itemId',
    {
      schema: {
        tags: ['Cart'],
        summary: 'Change the quantity of a cart line',
        security,
        params: itemParams,
        body: updateItemBody,
        response: { 200: cartSchema, ...pick(400, 401, 404, 409) },
      },
    },
    async (req, reply) => {
      const owner = cart.resolveOwner(req, reply, false);
      if (!owner) return reply.status(404).send({ code: 'NOT_FOUND', message: 'Cart item not found', requestId: req.id });
      return cart.updateItem(owner, req.params.itemId, req.body.quantity);
    },
  );

  app.delete(
    '/items/:itemId',
    {
      schema: { tags: ['Cart'], summary: 'Remove a cart line', security, params: itemParams, response: { 200: cartSchema, ...pick(401, 404) } },
    },
    async (req, reply) => {
      const owner = cart.resolveOwner(req, reply, false);
      if (!owner) return reply.status(404).send({ code: 'NOT_FOUND', message: 'Cart item not found', requestId: req.id });
      return cart.removeItem(owner, req.params.itemId);
    },
  );

  app.post(
    '/merge',
    {
      schema: {
        tags: ['Cart'],
        summary: "Merge the guest cart into the logged-in user's cart",
        description:
          'Call right after login or register (or after a session is restored) with the Bearer token. Folds the cart of the ' +
          'signed `guest_session_id` cookie into the account (quantities summed, capped at 10 per size), clears the guest ' +
          'cookie, and returns the merged cart. Idempotent: without a guest cart it just returns the account cart.',
        security: [{ bearerAuth: [] }],
        response: { 200: cartSchema, ...pick(401) },
      },
    },
    async (req, reply) => {
      if (!req.authUser) throw AppError.unauthorized();
      const guest = cart.readGuestSession(req);
      if (guest) {
        await cart.mergeGuestCart(guest, req.authUser.sub);
        cart.clearGuestSession(reply);
      }
      return cart.getCartView(await cart.findCartId({ userId: req.authUser.sub }));
    },
  );

  app.delete(
    '',
    { schema: { tags: ['Cart'], summary: 'Empty the cart', security, response: { 204: z.void(), ...pick(401) } } },
    async (req, reply) => {
      const owner = cart.resolveOwner(req, reply, false);
      if (owner) await cart.clearCart(owner);
      return reply.status(204).send();
    },
  );
};
