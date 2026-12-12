import { readFile } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { validateEnv } from './config/env.schema';
import { createAssistantModel } from './modules/assistant-worker/model/configured-model';
import {
  indexFixturePolicies,
  indexPolicies,
} from './modules/assistant-worker/knowledge/index-policies';
import { createDataSourceOptions } from './platform/db/data-source.options';

const policiesSchema = z
  .array(
    z.strictObject({
      sourceId: z
        .string()
        .min(1)
        .max(80)
        .regex(/^[a-zA-Z0-9._-]+$/),
      title: z.string().trim().min(1).max(160),
      text: z.string().trim().min(1).max(4000),
      customerVisible: z.boolean().optional(),
    }),
  )
  .min(1)
  .refine(
    (policies) =>
      new Set(policies.map((policy) => policy.sourceId)).size ===
      policies.length,
  );

async function main(): Promise<void> {
  const config = validateEnv(process.env);
  if (!config.DATABASE_URL)
    throw new Error('WORKER_DATABASE_URL is not configured');
  const knowledgeFile = process.env.AI_KNOWLEDGE_FILE;
  if (
    !knowledgeFile &&
    config.AI_MODE !== 'fixture' &&
    process.env.AI_REQUIRE_KNOWLEDGE_FILE === 'true'
  ) {
    throw new Error(
      'Set AI_KNOWLEDGE_FILE to the approved production knowledge file',
    );
  }
  let policies: z.infer<typeof policiesSchema> | undefined;
  if (knowledgeFile) {
    try {
      policies = policiesSchema.parse(
        JSON.parse(await readFile(knowledgeFile, 'utf8')),
      );
    } catch {
      throw new Error(
        'AI_KNOWLEDGE_FILE must be a readable JSON array of policies with unique source IDs',
      );
    }
  }
  const model = createAssistantModel(config);
  const db = await new DataSource(
    createDataSourceOptions(config.DATABASE_URL),
  ).initialize();
  try {
    const indexed = policies
      ? await indexPolicies(db, model, policies)
      : await indexFixturePolicies(db, model);
    console.log(`Indexed ${indexed} policies with ${model.embeddingModel}`);
  } finally {
    await db.destroy();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Knowledge indexing failed',
  );
  process.exitCode = 1;
});
