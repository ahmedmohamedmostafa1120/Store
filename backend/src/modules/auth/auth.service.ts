import { createHash, randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { refreshTokens, users, type UserRole } from '../../db/schema.js';
import { AppError, ErrorCode, isDuplicateKeyError } from '../../shared/errors.js';

// OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1).
const ARGON_OPTS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => argon2.hash(password, ARGON_OPTS);

// Verified against when the email doesn't exist, so response time doesn't reveal registered emails.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(16).toString('hex')));

export type PublicUser = { id: string; email: string; role: UserRole; createdAt: string };
const toPublic = (u: typeof users.$inferSelect): PublicUser => ({
  id: u.id,
  email: u.email,
  role: u.role,
  createdAt: u.createdAt.toISOString(),
});

export async function registerUser(email: string, password: string): Promise<PublicUser> {
  const id = randomUUID();
  try {
    await db.insert(users).values({ id, email, passwordHash: await hashPassword(password), role: 'customer' });
  } catch (err) {
    if (isDuplicateKeyError(err, 'users_email_unique')) {
      throw AppError.conflict('An account with this email already exists', ErrorCode.EMAIL_TAKEN);
    }
    throw err;
  }
  return getUserById(id);
}

export async function verifyCredentials(email: string, password: string): Promise<PublicUser> {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) {
    await argon2.verify(await getDummyHash(), password).catch(() => false);
    throw AppError.unauthorized('Invalid email or password', ErrorCode.INVALID_CREDENTIALS);
  }
  const ok = await argon2.verify(user.passwordHash, password);
  if (!ok) throw AppError.unauthorized('Invalid email or password', ErrorCode.INVALID_CREDENTIALS);

  if (argon2.needsRehash(user.passwordHash, ARGON_OPTS)) {
    await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id));
  }
  return toPublic(user);
}

export async function getUserById(id: string): Promise<PublicUser> {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw AppError.notFound('User');
  return toPublic(user);
}

// ---------------------------------------------------------------------------
// Refresh tokens: opaque random strings, stored hashed, rotated on every use.
// Presenting an already-rotated token is treated as theft: the whole family is revoked.
// ---------------------------------------------------------------------------
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const refreshExpiry = () => new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

export async function issueRefreshToken(userId: string, userAgent?: string, familyId: string = randomUUID()) {
  const token = randomBytes(48).toString('base64url');
  const id = randomUUID();
  const expiresAt = refreshExpiry();
  await db.insert(refreshTokens).values({
    id,
    userId,
    tokenHash: sha256(token),
    familyId,
    expiresAt,
    userAgent: userAgent?.slice(0, 255),
  });
  return { id, token, expiresAt };
}

export async function rotateRefreshToken(presented: string, userAgent?: string) {
  const [row] = await db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, sha256(presented))).limit(1);
  if (!row) throw AppError.unauthorized('Invalid refresh token');

  if (row.revokedAt) {
    // Reuse of a rotated token: revoke every token in this login session.
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
    throw AppError.unauthorized('Refresh token has been revoked');
  }
  if (row.expiresAt.getTime() <= Date.now()) throw AppError.unauthorized('Refresh token expired', ErrorCode.TOKEN_EXPIRED);

  const next = await issueRefreshToken(row.userId, userAgent, row.familyId);
  // Conditional update guards against two concurrent refreshes with the same token.
  const [res] = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date(), replacedById: next.id })
    .where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.revokedAt)));
  if (res.affectedRows !== 1) {
    await db.delete(refreshTokens).where(eq(refreshTokens.id, next.id));
    throw AppError.unauthorized('Refresh token has been revoked');
  }
  return { user: await getUserById(row.userId), refresh: next };
}

export async function revokeRefreshToken(presented: string): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, sha256(presented)), isNull(refreshTokens.revokedAt)));
}
