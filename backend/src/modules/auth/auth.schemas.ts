import { z } from 'zod';
import { userRoles } from '../../db/schema.js';

export const emailSchema = z
  .email()
  .max(255)
  .transform((e) => e.trim().toLowerCase());

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const registerBody = z.object({ email: emailSchema, password: passwordSchema });
export const loginBody = z.object({ email: emailSchema, password: z.string().min(1).max(128) });

export const publicUserSchema = z
  .object({
    id: z.string(),
    email: z.string(),
    role: z.enum(userRoles),
    createdAt: z.string(),
  })
  .meta({ id: 'User' });

export const authResponse = z
  .object({
    user: publicUserSchema,
    accessToken: z.string(),
    tokenType: z.literal('Bearer'),
    expiresIn: z.string().describe('Access token lifetime, e.g. "15m"'),
  })
  .meta({ id: 'AuthResponse' });

export const refreshResponse = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.string(),
});
