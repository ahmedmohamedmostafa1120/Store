import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env.js';
import { AppError, ErrorCode } from '../errors.js';
import type { Result } from 'ioredis';
import { redis } from '../redis.js';

/**
 * Redis-backed fixed-window rate limiter with one shared bucket per tier, so e.g. login and
 * register draw from the same 5/min allowance for an IP. Counters live in Redis,
 * so limits hold across multiple API instances.
 */
export type RateLimitTier = {
  name: string;
  max: number;
  windowMs: number;
  /** 'ip' keys on the client IP; 'user' keys on the authenticated user (falls back to IP). */
  keyBy: 'ip' | 'user';
};

export const rateLimitTiers = {
  /** Credential endpoints (login, register): small, to slow down credential stuffing. */
  auth: { name: 'auth', max: env.RATE_LIMIT_AUTH_PER_MIN, windowMs: 60_000, keyBy: 'ip' },
  /** Session upkeep (refresh, me, logout): separate bucket so silent refresh can't use up the login allowance. */
  authSession: { name: 'auth-session', max: env.RATE_LIMIT_AUTH_SESSION_PER_MIN, windowMs: 60_000, keyBy: 'ip' },
  checkout: { name: 'checkout', max: env.RATE_LIMIT_ORDERS_PER_MIN, windowMs: 60_000, keyBy: 'user' },
  orders: { name: 'orders', max: env.RATE_LIMIT_ORDERS_PER_MIN, windowMs: 60_000, keyBy: 'user' },
  products: { name: 'products', max: env.RATE_LIMIT_PRODUCTS_PER_MIN, windowMs: 60_000, keyBy: 'ip' },
} satisfies Record<string, RateLimitTier>;

const SCRIPT = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return { current, ttl }
`;

redis.defineCommand('rateLimitHit', { numberOfKeys: 1, lua: SCRIPT });
declare module 'ioredis' {
  interface RedisCommander<Context> {
    rateLimitHit(key: string, windowMs: number): Result<[number, number], Context>;
  }
}

/**
 * Returns a hook. For 'user' tiers, register it as a `preHandler` after `authenticate`
 * (which runs in `onRequest`) so the user id is known.
 */
export function rateLimit(tier: RateLimitTier) {
  return async function rateLimitHook(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    const identity = tier.keyBy === 'user' && req.authUser ? `u:${req.authUser.sub}` : `ip:${req.ip}`;
    const key = `rl:${tier.name}:${identity}`;

    let count: number;
    let ttl: number;
    try {
      [count, ttl] = await redis.rateLimitHit(key, tier.windowMs);
    } catch (err) {
      // Fail open: an unavailable Redis must not take the whole API down.
      req.log.warn({ err, tier: tier.name }, 'rate limiter unavailable; allowing request');
      return;
    }

    const resetSeconds = Math.max(0, Math.ceil((ttl > 0 ? ttl : tier.windowMs) / 1000));
    reply.header('x-ratelimit-limit', tier.max);
    reply.header('x-ratelimit-remaining', Math.max(0, tier.max - count));
    reply.header('x-ratelimit-reset', resetSeconds);

    if (count > tier.max) {
      reply.header('retry-after', resetSeconds);
      throw new AppError(429, ErrorCode.RATE_LIMITED, `Rate limit exceeded, retry in ${resetSeconds}s`, {
        tier: tier.name,
        limit: tier.max,
        windowSeconds: tier.windowMs / 1000,
        retryAfterSeconds: resetSeconds,
      });
    }
  };
}
