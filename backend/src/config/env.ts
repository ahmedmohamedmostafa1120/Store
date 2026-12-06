import 'dotenv/config';
import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: bool.default(false),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  DATABASE_URL: z.string().url().default('mysql://sneakers:sneakers@localhost:3306/sneakers'),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters'),

  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  CURRENCY: z.string().length(3).default('usd'),

  RESERVATION_TTL_MINUTES: z.coerce.number().int().positive().default(10),
  RESERVATION_SWEEP_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
  SHIPPING_FLAT_CENTS: z.coerce.number().int().nonnegative().default(1500),
  FREE_SHIPPING_THRESHOLD_CENTS: z.coerce.number().int().nonnegative().default(20000),

  CATALOG_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(120),
  PRODUCT_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().positive().default(5),
  // Session upkeep (refresh, me, logout) gets its own, larger bucket so silent refresh in several
  // tabs can never lock a shopper out of logging in, and vice versa.
  RATE_LIMIT_AUTH_SESSION_PER_MIN: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_ORDERS_PER_MIN: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_PRODUCTS_PER_MIN: z.coerce.number().int().positive().default(120),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@sneakers.local'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('Admin123!ChangeMe'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
/** True when Stripe is fully configured. Otherwise payments run in local dev test mode. */
export const stripeEnabled = Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);

if (isProd && !stripeEnabled) {
  // eslint-disable-next-line no-console
  console.error('STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are required in production.');
  process.exit(1);
}
