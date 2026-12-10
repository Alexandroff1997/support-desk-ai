import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/env.schema';
import {
  AssistantFailure,
  FixtureAssistantModel,
  validateDraft,
} from './assistant-model';
import { createAssistantModel } from './configured-model';
import { DraftJobRepository, type DraftJob } from './draft-job.repository';
import { KnowledgeRepository } from './knowledge';
import { SupportClient } from './support-client';

function requestedOrder(
  question: string,
  linked: number | null,
): number | null {
  const wantsStatus =
    /статус|где|отслеж|трек|когда|status|where|track|when/i.test(question);
  if (!wantsStatus) return null;

  const explicit =
    /(?:заказ\p{L}*|order)\s*[№#]?\s*(\d{1,10})(?!\d)|[№#]\s*(\d{1,10})(?!\d)/iu.exec(
      question,
    );
  if (!explicit) return linked;
  const number = Number(explicit[1] ?? explicit[2]);
  return number > 0 && number <= 2_147_483_647 ? number : null;
}

@Injectable()
export class DraftRunnerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(DraftRunnerService.name);
  private readonly stop = new AbortController();
  private readonly fallback = new FixtureAssistantModel();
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
    try {
      const context = await this.support.context(job);
      const trigger = context.messages.at(-1)!;
      if (trigger.authorRole !== 'customer') {
        throw new AssistantFailure('Trigger is not a customer message', false);
      }
      const question = trigger.text;
      const orderNumber = requestedOrder(question, context.orderNumber);
      // One tool call per attempt, selected from the verified trigger before generating a draft.
      const order = orderNumber
        ? await this.support.orderStatus(job, orderNumber)
        : null;
      const sources = await this.knowledge.find(this.model, question);
      const input = {
        question,
        ticket: { subject: context.subject, description: context.description },
        history: context.messages.slice(-12).map(({ authorRole, text }) => ({
          authorRole,
          text: text.slice(0, 1200),
        })),
        sources,
        order,
      };
      const model = sources.length === 0 ? this.fallback : this.model;
      const generated = validateDraft(await model.draft(input), sources);
      await this.jobs.complete(
        job,
        {
          id: randomUUID(),
          sourceMessageId: job.sourceMessageId,
          createdAt: new Date().toISOString(),
          needsHuman: sources.length === 0 || (order !== null && 'code' in order),
          ...generated,
        },
        {
          triggerSeq: context.triggerSeq,
          model:
            model === this.fallback
              ? this.fallback.embeddingModel
              : this.model.embeddingModel,
          sourceIds: sources.map((source) => source.sourceId),
          order,
        },
      );
    } catch (error) {
      const failure =
        error instanceof AssistantFailure
          ? error
          : new AssistantFailure('Draft processing failed', true);
      await this.jobs.fail(job, failure.code, failure.retryable);
    }
  }
}
