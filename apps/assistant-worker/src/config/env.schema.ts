import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65535);
const envSchema = z
  .object({
    WORKER_PORT: portSchema.optional(),
    PORT: portSchema.optional(),
    WORKER_DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
    ASSISTANT_API_TOKEN: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z
        .string()
        .min(32)
        .regex(/^[A-Za-z0-9._~-]+$/)
        .optional(),
    ),
    ASSISTANT_API_URL: z
      .url({ protocol: /^https?$/ })
      .default('http://localhost:3001'),
    AI_MODE: z.enum(['fixture', 'openai', 'openrouter']).default('fixture'),
    OPENAI_API_KEY: z.string().optional(),
    AI_OPENAI_MODEL: z.string().min(1).default('gpt-4.1-mini'),
    AI_OPENAI_BASE_URL: z
      .url({ protocol: /^https?$/ })
      .default('https://api.openai.com/v1/'),
    OPENROUTER_API_KEY: z.string().trim().optional(),
    AI_OPENROUTER_MODEL: z
      .string()
      .trim()
      .min(1)
      .default('openai/gpt-4.1-mini'),
    AI_OPENROUTER_EMBEDDING_MODEL: z
      .string()
      .trim()
      .min(1)
      .default('openai/text-embedding-3-small'),
    KAFKA_BROKERS: z
      .string()
      .optional()
      .transform((value) =>
        value
          ?.split(',')
          .map((broker) => broker.trim())
          .filter(Boolean),
      ),
  })
  .refine(
    (value) => value.AI_MODE !== 'openai' || Boolean(value.OPENAI_API_KEY),
    {
      path: ['OPENAI_API_KEY'],
      message: 'Required when AI_MODE is openai',
    },
  )
  .refine(
    (value) =>
      value.AI_MODE !== 'openrouter' || Boolean(value.OPENROUTER_API_KEY),
    {
      path: ['OPENROUTER_API_KEY'],
      message: 'Required when AI_MODE is openrouter',
    },
  );

export function validateEnv(input: Record<string, unknown>) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const variables = result.error.issues.map((issue) => issue.path.join('.'));
    throw new Error(`Invalid environment variables: ${variables.join(', ')}`);
  }

  return {
    PORT: result.data.WORKER_PORT ?? result.data.PORT ?? 3002,
    DATABASE_URL: result.data.WORKER_DATABASE_URL,
    ASSISTANT_API_TOKEN: result.data.ASSISTANT_API_TOKEN,
    ASSISTANT_API_URL: result.data.ASSISTANT_API_URL,
    AI_MODE: result.data.AI_MODE,
    OPENAI_API_KEY: result.data.OPENAI_API_KEY,
    AI_OPENAI_MODEL: result.data.AI_OPENAI_MODEL,
    AI_OPENAI_BASE_URL: result.data.AI_OPENAI_BASE_URL.replace(/\/?$/, '/'),
    OPENROUTER_API_KEY: result.data.OPENROUTER_API_KEY,
    AI_OPENROUTER_MODEL: result.data.AI_OPENROUTER_MODEL,
    AI_OPENROUTER_EMBEDDING_MODEL: result.data.AI_OPENROUTER_EMBEDDING_MODEL,
    KAFKA_BROKERS: result.data.KAFKA_BROKERS?.length
      ? result.data.KAFKA_BROKERS
      : undefined,
  };
}

export type AppConfig = ReturnType<typeof validateEnv>;
