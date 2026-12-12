import { z } from 'zod';
import { uuidSchema, userRoleSchema } from './primitives';

export const sessionCookieName = 'sid' as const;

const emailSchema = z.email().max(254);

export const loginRequestSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const userSchema = z
  .object({
    id: uuidSchema,
    email: emailSchema,
    role: userRoleSchema,
    displayName: z.string().min(1).max(120).nullable(),
  })
  .strict();
export type User = z.infer<typeof userSchema>;

export const meResponseSchema = z.object({ user: userSchema }).strict();
export type MeResponse = z.infer<typeof meResponseSchema>;

export const loginResponseSchema = meResponseSchema;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
