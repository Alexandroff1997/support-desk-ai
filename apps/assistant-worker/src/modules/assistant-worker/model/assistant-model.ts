import {
  type BotDecision,
  type DraftCitation,
  type OrderToolResult,
} from '@support-desk/contracts';
import { z } from 'zod';

export const embeddingDimensions = 256;
export const embeddingSchema = z.array(z.number()).length(embeddingDimensions);

export class AssistantFailure extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
  ) {
    super(code);
  }
}

export interface PolicySource extends DraftCitation {
  text: string;
}

export interface AssistantTurnInput {
  question: string;
  ticket: { subject: string; description: string };
  history: {
    authorRole: 'customer' | 'agent' | 'bot' | 'system';
    text: string;
  }[];
  sources: PolicySource[];
  linkedOrderNumber: number | null;
}

export interface BotTurnInput {
  question: string;
  ticket: { subject: string; description: string };
  history: {
    authorRole: 'customer' | 'agent' | 'bot' | 'system';
    text: string;
  }[];
  sources: PolicySource[];
}

export interface BotTurn {
  decision: BotDecision;
  model: string;
}

export interface AssistantModel {
  readonly embeddingModel: string;
  readonly maxCosineDistance?: number;
  embed(
    text: string,
    signal?: AbortSignal,
    purpose?: 'document' | 'query',
  ): Promise<number[]>;
}

export const draftOutputSchema = z.strictObject({
  text: z.string().trim().min(1).max(4000),
  citationIds: z.array(z.string().min(1).max(80)).max(3),
});
export const turnDraftOutputSchema = draftOutputSchema.extend({
  needsHuman: z.boolean(),
});
export type AssistantTurnDraft = z.infer<typeof turnDraftOutputSchema>;

export interface ModelDraft {
  draft: AssistantTurnDraft;
  model: string;
}

export const orderNumberSchema = z.int().min(1).max(2_147_483_647);
export const orderStatusArgumentsSchema = z.strictObject({
  orderNumber: orderNumberSchema,
});

export interface OrderStatusTurn {
  kind: 'toolCall';
  call: {
    id: string;
    name: 'getOrderStatus';
    arguments: z.infer<typeof orderStatusArgumentsSchema>;
  };
  assistantMessage: unknown;
}

export type AssistantTurn = ({ kind: 'draft' } & ModelDraft) | OrderStatusTurn;

export interface OrderStatusContinuation {
  turn: OrderStatusTurn;
  toolCallId: string;
  result: OrderToolResult;
}

export interface AssistantTurnModel extends AssistantModel {
  readonly mode: 'fixture' | 'openai' | 'openrouter';
  startTurn(
    input: AssistantTurnInput,
    signal?: AbortSignal,
  ): Promise<AssistantTurn>;
  finishTurn(
    input: AssistantTurnInput,
    continuation: OrderStatusContinuation,
    signal?: AbortSignal,
  ): Promise<ModelDraft>;
  botTurn(input: BotTurnInput, signal?: AbortSignal): Promise<BotTurn>;
}

export const invalidOrderToolArguments = 'Invalid order tool arguments';
export const providerDraftRefused = 'Provider refused draft';
