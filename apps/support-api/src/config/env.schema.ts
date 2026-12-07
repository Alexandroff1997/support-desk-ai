import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);
const envSchema = z.object({
  API_PORT: portSchema.optional(),
  PORT: portSchema.optional(),
  API_DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
});

export function validateEnv(input: Record<string, unknown>) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const variables = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Invalid environment variables: ${variables.join(', ')}`);
  }

  return {
    PORT: result.data.API_PORT ?? result.data.PORT ?? 3001,
    DATABASE_URL: result.data.API_DATABASE_URL,
    REDIS_URL: result.data.REDIS_URL,
  };
}

export type AppConfig = ReturnType<typeof validateEnv>;
