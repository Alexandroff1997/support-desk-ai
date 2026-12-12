import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);
const originListSchema = z
  .string()
  .transform((value) => value.split(',').map((origin) => origin.trim()))
  .pipe(
    z.array(
      z
        .url({ protocol: /^https?$/ })
        .refine(
          (origin) => URL.canParse(origin) && new URL(origin).origin === origin,
        ),
    ),
  );
const envSchema = z.object({
  API_PORT: portSchema.optional(),
  PORT: portSchema.optional(),
  API_DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
  API_ALLOWED_ORIGINS: originListSchema.optional(),
  API_COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  API_TRUST_PROXY: z.enum(['true', 'false']).optional(),
  KAFKA_BROKERS: z.string().optional(),
  ASSISTANT_API_TOKEN: z.string().optional(),
  AI_FIRST_LINE_ENABLED: z.enum(['true', 'false']).default('false'),
  AI_BOT_MAX_CLARIFICATIONS: z.coerce.number().int().min(0).max(10).default(2),
  AI_BOT_MAX_FAILED_SOLUTIONS: z.coerce.number().int().min(1).max(10).default(2),
  AI_BOT_MAX_REPLIES: z.coerce.number().int().min(1).max(20).default(6),
  AI_BOT_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(20_000),
  AI_BOT_DEBOUNCE_MS: z.coerce.number().int().min(0).max(10_000).default(1_500),
  NODE_ENV: z.string().optional(),
});

export function validateEnv(input: Record<string, unknown>) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const variables = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Invalid environment variables: ${variables.join(', ')}`);
  }

  const production = result.data.NODE_ENV === 'production';
  return {
    PORT: result.data.API_PORT ?? result.data.PORT ?? 3001,
    DATABASE_URL: result.data.API_DATABASE_URL,
    REDIS_URL: result.data.REDIS_URL,
    KAFKA_BROKERS:
      result.data.KAFKA_BROKERS?.split(',')
        .map((broker) => broker.trim())
        .filter(Boolean) ?? [],
    ASSISTANT_API_TOKEN: result.data.ASSISTANT_API_TOKEN,
    AI_FIRST_LINE_ENABLED: result.data.AI_FIRST_LINE_ENABLED === 'true',
    AI_BOT_MAX_CLARIFICATIONS: result.data.AI_BOT_MAX_CLARIFICATIONS,
    AI_BOT_MAX_FAILED_SOLUTIONS: result.data.AI_BOT_MAX_FAILED_SOLUTIONS,
    AI_BOT_MAX_REPLIES: result.data.AI_BOT_MAX_REPLIES,
    AI_BOT_TIMEOUT_MS: result.data.AI_BOT_TIMEOUT_MS,
    AI_BOT_DEBOUNCE_MS: result.data.AI_BOT_DEBOUNCE_MS,
    ALLOWED_ORIGINS:
      result.data.API_ALLOWED_ORIGINS ??
      (production
        ? []
        : [
            'http://localhost:3000',
            'http://localhost:3001',
            'http://127.0.0.1:3000',
            'http://127.0.0.1:3001',
          ]),
    COOKIE_SECURE: production || result.data.API_COOKIE_SECURE === 'true',
    TRUST_PROXY: result.data.API_TRUST_PROXY === 'true',
  };
}

export type AppConfig = ReturnType<typeof validateEnv>;
