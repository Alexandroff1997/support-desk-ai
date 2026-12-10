import type { AppConfig } from '../../config/env.schema';
import {
  FixtureAssistantModel,
  OpenAiAssistantModel,
  type AssistantTurnModel,
} from './assistant-model';

type ModelConfig = Pick<
  AppConfig,
  'AI_MODE' | 'OPENAI_API_KEY' | 'AI_OPENAI_MODEL' | 'AI_OPENAI_BASE_URL'
>;

export function createAssistantModel(config: ModelConfig): AssistantTurnModel {
  if (config.AI_MODE === 'fixture') return new FixtureAssistantModel();
  if (!config.OPENAI_API_KEY)
    throw new Error('OPENAI_API_KEY is not configured');
  return new OpenAiAssistantModel(
    config.OPENAI_API_KEY,
    config.AI_OPENAI_MODEL,
    config.AI_OPENAI_BASE_URL,
  );
}
