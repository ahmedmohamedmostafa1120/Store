import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { env, isProd } from '../../config/env.js';
import { authenticate, currentUserId } from '../../shared/middleware/auth.js';
import { rateLimit, rateLimitTiers } from '../../shared/middleware/rate-limit.js';
import { pick } from '../../shared/schemas.js';
import { clearGuestSession, mergeGuestCart, readGuestSession } from '../cart/cart.service.js';
import { authResponse, loginBody, publicUserSchema, refreshResponse, registerBody } from './auth.schemas.js';
import * as auth from './auth.service.js';

export const REFRESH_COOKIE = 'refresh_token';
const REFRESH_COOKIE_PATH = '/api/auth';

function setRefreshCookie(reply: FastifyReply, token: string, expiresAt: Date) {
  reply.setCookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    // The SPA on localhost:5173 and the API on localhost:4000 are same-site (ports do not count), so Strict works.
    // Through the Vite dev proxy the cookie is first-party to localhost:5173 anyway.
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

async function startSession(req: FastifyRequest, reply: FastifyReply, user: auth.PublicUser) {
  const refresh = await auth.issueRefreshToken(user.id, req.headers['user-agent']);
  setRefreshCookie(reply, refresh.token, refresh.expiresAt);

  const guest = readGuestSession(req);
  if (guest) {
    await mergeGuestCart(guest, user.id);
    clearGuestSession(reply);
  }

  const accessToken = await reply.jwtSign({ sub: user.id, email: user.email, role: user.role });
  return { user, accessToken, tokenType: 'Bearer' as const, expiresIn: env.ACCESS_TOKEN_TTL };
}

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  // Login and register share the small per-IP credential bucket. Refresh, me and logout use a
  // separate, larger session bucket: a SPA refreshes silently (often from several tabs), and that
  // must not lock the shopper out of logging in.
  const credentialLimit = rateLimit(rateLimitTiers.auth);
  const sessionLimit = rateLimit(rateLimitTiers.authSession);

  app.post(
    '/register',
    {
      onRequest: credentialLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Create a customer account',
        description:
          'Returns an access token and sets an HTTP-only `refresh_token` cookie. Any guest cart is merged into the new account ' +
          '(clients may also call `POST /api/cart/merge` afterwards; it is idempotent).',
        body: registerBody,
        response: { 201: authResponse, ...pick(400, 409, 429) },
      },
    },
    async (req, reply) => {
      const user = await auth.registerUser(req.body.email, req.body.password);
      return reply.status(201).send(await startSession(req, reply, user));
    },
  );

  app.post(
    '/login',
    {
      onRequest: credentialLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Log in with email and password',
        body: loginBody,
        response: { 200: authResponse, ...pick(400, 401, 429) },
      },
    },
    async (req, reply) => {
      const user = await auth.verifyCredentials(req.body.email, req.body.password);
      return startSession(req, reply, user);
    },
  );

  app.post(
    '/refresh',
    {
      onRequest: sessionLimit,
      schema: {
        tags: ['Auth'],
        summary: 'Exchange the refresh cookie for a new access token',
        description: 'Rotates the refresh token. Reusing an old refresh token revokes the whole session.',
        response: { 200: refreshResponse, ...pick(401, 429) },
      },
    },
    async (req, reply) => {
      const presented = req.cookies[REFRESH_COOKIE];
      if (!presented) return reply.status(401).send({ code: 'UNAUTHORIZED', message: 'Missing refresh token', requestId: req.id });
      try {
        const { user, refresh } = await auth.rotateRefreshToken(presented, req.headers['user-agent']);
        setRefreshCookie(reply, refresh.token, refresh.expiresAt);
        const accessToken = await reply.jwtSign({ sub: user.id, email: user.email, role: user.role });
        return { accessToken, tokenType: 'Bearer' as const, expiresIn: env.ACCESS_TOKEN_TTL };
      } catch (err) {
        reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
        throw err;
      }
    },
  );

  app.post(
    '/logout',
    { onRequest: sessionLimit, schema: { tags: ['Auth'], summary: 'Revoke the refresh token and clear the cookie', response: { 204: z.void(), ...pick(429) } } },
    async (req, reply) => {
      const presented = req.cookies[REFRESH_COOKIE];
      if (presented) await auth.revokeRefreshToken(presented);
      reply.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
      return reply.status(204).send();
    },
  );

  app.get(
    '/me',
    {
      onRequest: [sessionLimit, authenticate],
      schema: {
        tags: ['Auth'],
        summary: 'Get the current user',
        security: [{ bearerAuth: [] }],
        response: { 200: publicUserSchema, ...pick(401, 429) },
      },
    },
    async (req) => auth.getUserById(currentUserId(req)),
  );
};
