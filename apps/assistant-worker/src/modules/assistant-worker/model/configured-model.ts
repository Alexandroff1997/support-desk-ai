import type { AppConfig } from '../../../config/env.schema';
import { FixtureAssistantModel } from './fixture-assistant-model';
import { OpenAiAssistantModel } from './open-ai-assistant-model';
import { type AssistantTurnModel } from './assistant-model';

type ModelConfig = Pick<
  AppConfig,
  | 'AI_MODE'
  | 'OPENAI_API_KEY'
  | 'AI_OPENAI_MODEL'
  | 'AI_OPENAI_BASE_URL'
  | 'OPENROUTER_API_KEY'
  | 'AI_OPENROUTER_MODEL'
  | 'AI_OPENROUTER_EMBEDDING_MODEL'
>;

export function createAssistantModel(config: ModelConfig): AssistantTurnModel {
  if (config.AI_MODE === 'fixture') return new FixtureAssistantModel();
  if (config.AI_MODE === 'openrouter') {
    if (!config.OPENROUTER_API_KEY)
      throw new Error('OPENROUTER_API_KEY is not configured');
    return new OpenAiAssistantModel(
      config.OPENROUTER_API_KEY,
      config.AI_OPENROUTER_MODEL,
      'https://openrouter.ai/api/v1/',
      'openrouter',
      config.AI_OPENROUTER_EMBEDDING_MODEL,
    );
  }
  if (!config.OPENAI_API_KEY)
    throw new Error('OPENAI_API_KEY is not configured');
  return new OpenAiAssistantModel(
    config.OPENAI_API_KEY,
    config.AI_OPENAI_MODEL,
    config.AI_OPENAI_BASE_URL,
  );
}
