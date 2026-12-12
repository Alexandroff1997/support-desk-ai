import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OrderToolResult } from '@support-desk/contracts';
import type { AppConfig } from '../../../config/env.schema';
import {
  AssistantFailure,
  invalidOrderToolArguments,
  providerDraftRefused,
  type AssistantTurnDraft,
  type AssistantTurnInput,
} from '../model/assistant-model';
import {
  expectedOrderNumber,
  isOrderStatusQuestion,
  reportsOrderStatus,
  validateOrderStatusArguments,
} from '../model/order-status';
import { requestedPolicy, reviewDraft, validateDraft } from '../model/draft-policy';
import { createAssistantModel } from '../model/configured-model';
import { DraftAttemptBudget, DraftAttemptTimeout } from '../execution/draft-attempt';
import {
  DraftJobRepository,
  maxDraftJobAttempts,
  type DraftJob,
} from './draft-job.repository';
import { KnowledgeRepository } from '../knowledge/knowledge.repository';
import { SupportClient } from '../support/support-client';

const reviewMessages = {
  'missing-order-number': 'Уточните, пожалуйста, номер заказа.',
  'order-not-found': 'Уточните, пожалуйста, номер заказа.',
  'order-tool-unavailable': 'Статус заказа оператор проверит вручную.',
  'order-status-unverified': 'Статус заказа оператор проверит вручную.',
  'no-evidence':
    'Уточните, пожалуйста, детали обращения. Оператор проверит ваш вопрос.',
  'model-refusal': 'Оператор проверит обращение и уточнит ответ.',
  'unverified-policy': '',
};

interface GeneratedDraft {
  draft: AssistantTurnDraft;
  model: string | null;
  order: OrderToolResult | null;
  template?: keyof typeof reviewMessages;
}

@Injectable()
export class DraftRunnerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DraftRunnerService.name);
  private readonly stop = new AbortController();
  private readonly model;
  private readonly enabled: boolean;
  private task?: Promise<void>;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly jobs: DraftJobRepository,
    private readonly knowledge: KnowledgeRepository,
    private readonly support: SupportClient,
  ) {
    this.enabled = Boolean(
      config.get('ASSISTANT_API_TOKEN', { infer: true }) &&
      config.get('KAFKA_BROKERS', { infer: true })?.length,
    );
    this.model = createAssistantModel({
      AI_MODE: config.get('AI_MODE', { infer: true }),
      OPENAI_API_KEY: config.get('OPENAI_API_KEY', { infer: true }),
      AI_OPENAI_MODEL: config.get('AI_OPENAI_MODEL', { infer: true }),
      AI_OPENAI_BASE_URL: config.get('AI_OPENAI_BASE_URL', { infer: true }),
      OPENROUTER_API_KEY: config.get('OPENROUTER_API_KEY', { infer: true }),
      AI_OPENROUTER_MODEL: config.get('AI_OPENROUTER_MODEL', { infer: true }),
      AI_OPENROUTER_EMBEDDING_MODEL: config.get(
        'AI_OPENROUTER_EMBEDDING_MODEL',
        {
          infer: true,
        },
      ),
    });
  }

  onApplicationBootstrap(): void {
    if (this.enabled) this.task = this.run();
  }

  async onModuleDestroy(): Promise<void> {
    this.stop.abort();
    await this.task;
  }

  private async run(): Promise<void> {
    while (!this.stop.signal.aborted) {
      try {
        const job = await this.jobs.claim();
        if (job) {
          await this.process(job);
          continue;
        }
      } catch {
        this.logger.warn('Draft queue is unavailable');
      }
      await delay(500, undefined, { signal: this.stop.signal }).catch(
        () => undefined,
      );
    }
  }

  private async process(job: DraftJob): Promise<void> {
    const attempt = new DraftAttemptBudget(job.leaseRemainingMs);
    try {
      const context = await attempt.run((signal) =>
        this.support.context(job, signal),
      );
      const trigger = context.messages.at(-1);
      if (trigger?.authorRole !== 'customer') {
        throw new AssistantFailure('Trigger is not a customer message', false);
      }
      const question = trigger.text;
      const sources = await attempt.run((signal) =>
        this.knowledge.find(this.model, question, signal),
      );
      const input: AssistantTurnInput = {
        question,
        ticket: { subject: context.subject, description: context.description },
        history: context.messages
          .slice(-13, -1)
          .map(({ authorRole, text }) => ({
            authorRole,
            text: text.slice(0, 1200),
          })),
        sources,
        linkedOrderNumber: context.orderNumber,
      };
      const { draft, model, order, template } = await this.generate(
        job,
        input,
        attempt,
      );
      const { needsHuman, ...output } = draft;
      const generated = validateDraft(output, sources);
      await this.jobs.complete(
        job,
        {
          id: randomUUID(),
          sourceMessageId: job.sourceMessageId,
          createdAt: new Date().toISOString(),
          needsHuman,
          ...generated,
        },
        {
          triggerSeq: context.triggerSeq,
          mode: this.model.mode,
          model,
          embeddingModel: this.model.embeddingModel,
          sourceIds: sources.map((source) => source.sourceId),
          citedSourceIds: generated.citations.map(
            (citation) => citation.sourceId,
          ),
          order,
          tool:
            order || template === 'order-tool-unavailable'
              ? {
                  name: 'getOrderStatus',
                  outcome: !order
                    ? 'unavailable'
                    : 'status' in order
                      ? 'success'
                      : 'not-found',
                }
              : null,
          durationMs: attempt.durationMs,
          origin: template ? 'template' : 'model',
          template,
        },
      );
    } catch (error) {
      const failure =
        error instanceof AssistantFailure
          ? error
          : new AssistantFailure(
              error instanceof DraftAttemptTimeout
                ? error.message
                : 'Draft processing failed',
              true,
            );
      await this.jobs.fail(job, failure.code, failure.retryable);
    } finally {
      attempt.dispose();
    }
  }

  private async generate(
    job: DraftJob,
    input: AssistantTurnInput,
    attempt: DraftAttemptBudget,
  ): Promise<GeneratedDraft> {
    let order: OrderToolResult | null = null;
    const policy = requestedPolicy(input);
    const review = (
      template: keyof typeof reviewMessages,
      text = reviewMessages[template],
    ): GeneratedDraft => ({
      draft: reviewDraft(policy?.source, text, order),
      model: null,
      order,
      template,
    });

    try {
      const turn = await attempt.run((signal) =>
        this.model.startTurn(input, signal),
      );
      if (turn.kind === 'draft') {
        if (isOrderStatusQuestion(input.question)) {
          return review(
            expectedOrderNumber(input) === null
              ? 'missing-order-number'
              : 'order-status-unverified',
          );
        }
        if (reportsOrderStatus(turn.draft.text))
          return review('order-status-unverified');
        if (turn.draft.citationIds.length === 0) return review('no-evidence');
        return { order, draft: turn.draft, model: turn.model };
      }

      const { orderNumber } = validateOrderStatusArguments(
        turn.call.arguments,
        input,
      );
      try {
        order = await attempt.run((signal) =>
          this.support.orderStatus(job, orderNumber, signal),
        );
      } catch (error) {
        if (
          (error instanceof DraftAttemptTimeout ||
            (error instanceof AssistantFailure && error.retryable)) &&
          job.attempts >= maxDraftJobAttempts
        ) {
          return review('order-tool-unavailable');
        }
        throw error;
      }
      const result = order;
      if ('code' in result) return review('order-not-found');

      const { draft, model } = await attempt.run((signal) =>
        this.model.finishTurn(
          input,
          {
            turn,
            toolCallId: turn.call.id,
            result,
          },
          signal,
        ),
      );
      if (
        policy &&
        (!policy.source || !draft.citationIds.includes(policy.source.sourceId))
      ) {
        return review(
          'unverified-policy',
          policy.source ? '' : policy.reviewText,
        );
      }
      return { order, draft, model };
    } catch (error) {
      if (error instanceof AssistantFailure) {
        if (error.code === providerDraftRefused) return review('model-refusal');
        if (
          error.code === invalidOrderToolArguments &&
          expectedOrderNumber(input) === null
        ) {
          return review('missing-order-number');
        }
      }
      throw error;
    }
  }
}
