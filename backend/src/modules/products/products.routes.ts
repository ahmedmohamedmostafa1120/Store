import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { env } from '../../config/env.js';
import { cached, invalidateCatalog } from '../../shared/cache.js';
import { requireAdmin } from '../../shared/middleware/auth.js';
import { rateLimit, rateLimitTiers } from '../../shared/middleware/rate-limit.js';
import { pick } from '../../shared/schemas.js';
import {
  addVariantBody,
  createProductBody,
  filtersResponse,
  idOrSlugParams,
  listProductsQuery,
  productDetailSchema,
  productIdParams,
  productListResponse,
  updateProductBody,
  updateVariantBody,
  variantParams,
} from './products.schemas.js';
import * as service from './products.service.js';

const admin = { onRequest: [requireAdmin] };
const adminSecurity = [{ bearerAuth: [] }];

export const productRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', rateLimit(rateLimitTiers.products));

  app.get(
    '',
    {
      schema: {
        tags: ['Products'],
        summary: 'Browse the catalog',
        description:
          'Paginated listing with multi-value brand and size filters, price range, sorting and full-text search ' +
          '(MySQL FULLTEXT for queries of 3+ characters, LIKE for shorter ones). Responses are cached in Redis and ' +
          'invalidated on any stock or price change. `x-cache` reports HIT or MISS.',
        querystring: listProductsQuery,
        response: { 200: productListResponse, ...pick(400, 429) },
      },
    },
    async (req, reply) => {
      const { value, hit } = await cached('list', req.query, env.CATALOG_CACHE_TTL_SECONDS, req.log, () =>
        service.listProducts(req.query),
      );
      reply.header('x-cache', hit ? 'HIT' : 'MISS');
      return value;
    },
  );

  app.get(
    '/filters',
    {
      schema: {
        tags: ['Products'],
        summary: 'Available brands, sizes and price range for filter UIs',
        response: { 200: filtersResponse, ...pick(429) },
      },
    },
    async (req, reply) => {
      const { value, hit } = await cached('filters', {}, env.CATALOG_CACHE_TTL_SECONDS, req.log, service.getFilters);
      reply.header('x-cache', hit ? 'HIT' : 'MISS');
      return value;
    },
  );

  app.get(
    '/:idOrSlug',
    {
      schema: {
        tags: ['Products'],
        summary: 'Product detail by id or slug',
        params: idOrSlugParams,
        response: { 200: productDetailSchema, ...pick(400, 404, 429) },
      },
    },
    async (req, reply) => {
      const { value, hit } = await cached('detail', req.params.idOrSlug.toLowerCase(), env.PRODUCT_CACHE_TTL_SECONDS, req.log, () =>
        service.getProduct(req.params.idOrSlug),
      );
      reply.header('x-cache', hit ? 'HIT' : 'MISS');
      return value;
    },
  );

  // ---- admin ----
  app.post(
    '',
    {
      ...admin,
      schema: {
        tags: ['Products (admin)'],
        summary: 'Create a product with its sizes',
        security: adminSecurity,
        body: createProductBody,
        response: { 201: productDetailSchema, ...pick(400, 401, 403, 409, 429) },
      },
    },
    async (req, reply) => {
      const product = await service.createProduct(req.body);
      await invalidateCatalog(req.log);
      return reply.status(201).send(product);
    },
  );

  app.patch(
    '/:id',
    {
      ...admin,
      schema: {
        tags: ['Products (admin)'],
        summary: 'Update product fields (price, activation, copy...)',
        security: adminSecurity,
        params: productIdParams,
        body: updateProductBody,
        response: { 200: productDetailSchema, ...pick(400, 401, 403, 404, 409, 429) },
      },
    },
    async (req) => {
      const product = await service.updateProduct(req.params.id, req.body);
      await invalidateCatalog(req.log);
      return product;
    },
  );

  app.post(
    '/:id/variants',
    {
      ...admin,
      schema: {
        tags: ['Products (admin)'],
        summary: 'Add a size',
        security: adminSecurity,
        params: productIdParams,
        body: addVariantBody,
        response: { 201: productDetailSchema, ...pick(400, 401, 403, 404, 409, 429) },
      },
    },
    async (req, reply) => {
      const product = await service.addVariant(req.params.id, req.body);
      await invalidateCatalog(req.log);
      return reply.status(201).send(product);
    },
  );

  app.patch(
    '/:id/variants/:variantId',
    {
      ...admin,
      schema: {
        tags: ['Products (admin)'],
        summary: 'Update stock or price override for a size',
        security: adminSecurity,
        params: variantParams,
        body: updateVariantBody,
        response: { 200: productDetailSchema, ...pick(400, 401, 403, 404, 409, 429) },
      },
    },
    async (req) => {
      const product = await service.updateVariant(req.params.id, req.params.variantId, req.body);
      await invalidateCatalog(req.log);
      return product;
    },
  );
};
