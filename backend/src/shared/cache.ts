import { createHash } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { redis } from './redis.js';

/**
 * Versioned read-through cache for the catalog.
 *
 * Every cache key embeds the current catalog version. Bumping the version (one INCR) makes
 * every cached listing and product detail unreachable at once, so invalidation on stock or
 * price changes is O(1) and can't miss a key. Stale entries simply age out via their TTL.
 * Cache failures never fail the request: we log and fall through to MySQL.
 */
const VERSION_KEY = 'catalog:version';

async function currentVersion(): Promise<string> {
  return (await redis.get(VERSION_KEY)) ?? '0';
}

export function hashKey(input: unknown): string {
  return createHash('sha1').update(JSON.stringify(input)).digest('hex');
}

export async function cached<T>(
  namespace: string,
  keyParts: unknown,
  ttlSeconds: number,
  log: FastifyBaseLogger,
  load: () => Promise<T>,
): Promise<{ value: T; hit: boolean }> {
  let key: string | undefined;
  try {
    const version = await currentVersion();
    key = `catalog:${namespace}:v${version}:${hashKey(keyParts)}`;
    const hit = await redis.get(key);
    if (hit !== null) return { value: JSON.parse(hit) as T, hit: true };
  } catch (err) {
    log.warn({ err }, 'catalog cache read failed; serving from database');
    key = undefined;
  }

  const value = await load();
  if (key) {
    redis.set(key, JSON.stringify(value), 'EX', ttlSeconds).catch((err) => {
      log.warn({ err }, 'catalog cache write failed');
    });
  }
  return { value, hit: false };
}

/** Invalidate all catalog listings and product details. Call after any stock/price/product change. */
export async function invalidateCatalog(log?: FastifyBaseLogger): Promise<void> {
  try {
    await redis.incr(VERSION_KEY);
  } catch (err) {
    log?.error({ err }, 'catalog cache invalidation failed');
  }
}
