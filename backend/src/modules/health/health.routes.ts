import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { pool } from '../../db/client.js';
import { redis } from '../../shared/redis.js';

const checkSchema = z.object({ status: z.enum(['up', 'down']), latencyMs: z.number(), error: z.string().optional() });
const healthSchema = z
  .object({
    status: z.enum(['ok', 'degraded']),
    uptimeSeconds: z.number(),
    timestamp: z.string(),
    checks: z.object({ mysql: checkSchema, redis: checkSchema }),
  })
  .meta({ id: 'Health' });

async function probe(fn: () => Promise<unknown>, timeoutMs = 2_000): Promise<z.infer<typeof checkSchema>> {
  const started = performance.now();
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${timeoutMs}ms`)), timeoutMs).unref()),
    ]);
    return { status: 'up', latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return { status: 'down', latencyMs: Math.round(performance.now() - started), error: (err as Error).message };
  }
}

export const healthRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/health',
    {
      logLevel: 'warn',
      schema: {
        tags: ['Health'],
        summary: 'Liveness + dependency check (MySQL SELECT 1, Redis PING)',
        response: { 200: healthSchema, 503: healthSchema },
      },
    },
    async (_req, reply) => {
      const [mysql, redisCheck] = await Promise.all([probe(() => pool.query('SELECT 1')), probe(() => redis.ping())]);
      const ok = mysql.status === 'up' && redisCheck.status === 'up';
      return reply.status(ok ? 200 : 503).send({
        status: ok ? 'ok' : 'degraded',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        checks: { mysql, redis: redisCheck },
      });
    },
  );
};
