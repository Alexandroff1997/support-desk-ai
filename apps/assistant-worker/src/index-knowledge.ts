import { DataSource } from 'typeorm';
import { validateEnv } from './config/env.schema';
import { createAssistantModel } from './modules/assistant-worker/configured-model';
import { indexFixturePolicies } from './modules/assistant-worker/knowledge';
import { createDataSourceOptions } from './platform/db/data-source.options';

async function main(): Promise<void> {
  const config = validateEnv(process.env);
  if (!config.DATABASE_URL)
    throw new Error('WORKER_DATABASE_URL is not configured');
  const model = createAssistantModel(config);
  const db = await new DataSource(
    createDataSourceOptions(config.DATABASE_URL),
  ).initialize();
  try {
    const indexed = await indexFixturePolicies(db, model);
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
