import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '../../db/schema.js';
import { AppError, ErrorCode } from '../errors.js';

export type AccessTokenPayload = { sub: string; email: string; role: UserRole };

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AccessTokenPayload;
    user: AccessTokenPayload;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `optionalAuth` when a valid bearer token is present. */
    authUser: AccessTokenPayload | null;
  }
}

function hasBearer(req: FastifyRequest): boolean {
  return /^Bearer\s+\S+/i.test(req.headers.authorization ?? '');
}

async function verify(req: FastifyRequest): Promise<AccessTokenPayload> {
  try {
    const payload = await req.jwtVerify<AccessTokenPayload>();
    req.authUser = payload;
    return payload;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'FST_JWT_AUTHORIZATION_TOKEN_EXPIRED') {
      throw AppError.unauthorized('Access token expired', ErrorCode.TOKEN_EXPIRED);
    }
    throw AppError.unauthorized('Invalid or missing access token');
  }
}

/** Require a valid `Authorization: Bearer <access token>`. */
export async function authenticate(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!hasBearer(req)) throw AppError.unauthorized();
  await verify(req);
}

/** Attach the user if a bearer token is present; reject only if the token is present but invalid. */
export async function optionalAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  req.authUser = null;
  if (hasBearer(req)) await verify(req);
}

export function requireRole(...roles: UserRole[]) {
  return async function roleGuard(req: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!req.authUser) await authenticate(req, reply);
    if (!req.authUser || !roles.includes(req.authUser.role)) throw AppError.forbidden();
  };
}

export const requireAdmin = requireRole('admin');

/** The authenticated user's id; use only on routes guarded by `authenticate`. */
export function currentUserId(req: FastifyRequest): string {
  if (!req.authUser) throw AppError.unauthorized();
  return req.authUser.sub;
}
