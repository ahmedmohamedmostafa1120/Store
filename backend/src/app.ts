import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { env, isProd, stripeEnabled } from './config/env.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { checkoutRoutes } from './modules/orders/checkout.routes.js';
import { orderRoutes } from './modules/orders/orders.routes.js';
import { webhookRoutes } from './modules/payments/webhooks.routes.js';
import { productRoutes } from './modules/products/products.routes.js';
import { registerErrorHandler } from './shared/middleware/error-handler.js';
import { genReqId, REQUEST_ID_HEADER, registerRequestId } from './shared/middleware/request-id.js';

export async function buildApp(opts: { logger?: FastifyServerOptions['logger'] } = {}) {
  const app = Fastify({
    logger: opts.logger ?? {
      level: env.LOG_LEVEL,
      // Structured JSON in production; pretty output locally if pino-pretty is installed.
      ...(isProd ? {} : { transport: { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l' } } }),
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.passwordHash'],
        censor: '[redacted]',
      },
    },
    genReqId,
    requestIdHeader: REQUEST_ID_HEADER,
    requestIdLogLabel: 'reqId',
    trustProxy: env.TRUST_PROXY,
    bodyLimit: 256 * 1024,
    routerOptions: { ignoreTrailingSlash: true },
    disableRequestLogging: false,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerRequestId(app);
  registerErrorHandler(app);

  await app.register(helmet, {
    // Swagger UI needs inline scripts/styles; relax CSP only for /docs.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        // Local dev runs over plain http.
        upgradeInsecureRequests: isProd ? [] : null,
      },
    },
    hsts: isProd,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true, // refresh-token and guest-cart cookies
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', REQUEST_ID_HEADER],
    exposedHeaders: [REQUEST_ID_HEADER, 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'retry-after', 'idempotent-replayed', 'x-cache'],
    maxAge: 600,
  });
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  await app.register(jwt, {
    secret: env.JWT_ACCESS_SECRET,
    sign: { expiresIn: env.ACCESS_TOKEN_TTL, algorithm: 'HS256' },
    verify: { algorithms: ['HS256'] },
  });
  app.decorateRequest('authUser', null);

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Sneaker Store API',
        version: '1.0.0',
        description:
          'REST API for the sneaker store. Errors are always `{ code, message, details, requestId }`. ' +
          `Payments: ${stripeEnabled ? 'Stripe' : 'local dev test mode (no Stripe keys set)'}.`,
      },
      servers: [{ url: `http://localhost:${env.PORT}` }],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          guestSession: { type: 'apiKey', in: 'cookie', name: 'guest_session_id' },
        },
      },
      tags: [
        { name: 'Health' },
        { name: 'Auth' },
        { name: 'Products' },
        { name: 'Products (admin)' },
        { name: 'Cart' },
        { name: 'Checkout' },
        { name: 'Orders' },
        { name: 'Orders (admin)' },
        { name: 'Webhooks' },
      ],
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  });
  await app.register(swaggerUi, { routePrefix: '/docs', uiConfig: { docExpansion: 'list', deepLinking: true } });

  await app.register(healthRoutes);
  await app.register(
    async (api) => {
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(productRoutes, { prefix: '/products' });
      await api.register(cartRoutes, { prefix: '/cart' });
      await api.register(checkoutRoutes, { prefix: '/checkout' });
      await api.register(orderRoutes, { prefix: '/orders' });
      await api.register(webhookRoutes, { prefix: '/webhooks' });
    },
    { prefix: '/api' },
  );

  return app;
}
