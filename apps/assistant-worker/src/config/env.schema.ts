import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);
const envSchema = z.object({
  WORKER_PORT: portSchema.optional(),
  PORT: portSchema.optional(),
  WORKER_DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
});

export function validateEnv(input: Record<string, unknown>) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const variables = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Invalid environment variables: ${variables.join(', ')}`);
  }

  return {
    PORT: result.data.WORKER_PORT ?? result.data.PORT ?? 3002,
    DATABASE_URL: result.data.WORKER_DATABASE_URL,
  };
}

export type AppConfig = ReturnType<typeof validateEnv>;
