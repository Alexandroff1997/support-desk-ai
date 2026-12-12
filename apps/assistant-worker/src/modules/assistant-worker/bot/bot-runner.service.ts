import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  BotDecision,
  OrderToolResult,
} from '@support-desk/contracts';
import type { AppConfig } from '../../../config/env.schema';
import { AssistantFailure, type BotTurnInput } from '../model/assistant-model';
import { expectedOrderNumber, isOrderStatusQuestion } from '../model/order-status';
import { createAssistantModel } from '../model/configured-model';
import {
  declinesSolution,
  deriveConversationTurn,
  offeredSourceIds,
} from './conversation-turn';
import { DraftAttemptBudget } from '../execution/draft-attempt';
import { KnowledgeRepository } from '../knowledge/knowledge.repository';
import { SupportClient } from '../support/support-client';

const orderNumberClarification = 'Уточните, пожалуйста, номер заказа.';
const statusNames: Record<
  Extract<OrderToolResult, { status: string }>['status'],
  string
> = {
  processing: 'обрабатывается',
  shipped: 'отправлен',
  delivered: 'доставлен',
  cancelled: 'отменён',
};

@Injectable()
export class BotRunnerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(BotRunnerService.name);
  private readonly stop = new AbortController();
  private readonly enabled: boolean;
  private readonly model;
  private task?: Promise<void>;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly support: SupportClient,
    private readonly knowledge: KnowledgeRepository,
  ) {
    this.enabled = Boolean(config.get('ASSISTANT_API_TOKEN', { infer: true }));
    this.model = createAssistantModel({
      AI_MODE: config.get('AI_MODE', { infer: true }),
      OPENAI_API_KEY: config.get('OPENAI_API_KEY', { infer: true }),
      AI_OPENAI_MODEL: config.get('AI_OPENAI_MODEL', { infer: true }),
      AI_OPENAI_BASE_URL: config.get('AI_OPENAI_BASE_URL', { infer: true }),
      OPENROUTER_API_KEY: config.get('OPENROUTER_API_KEY', { infer: true }),
      AI_OPENROUTER_MODEL: config.get('AI_OPENROUTER_MODEL', { infer: true }),
      AI_OPENROUTER_EMBEDDING_MODEL: config.get(
        'AI_OPENROUTER_EMBEDDING_MODEL',
        { infer: true },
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
        const job = await this.support.claimBot(this.stop.signal);
        if (job) {
          await this.process(job);
          continue;
        }
      } catch {
        if (!this.stop.signal.aborted)
          this.logger.warn('Bot queue is unavailable');
      }
      await delay(500, undefined, { signal: this.stop.signal }).catch(
        () => undefined,
      );
    }
  }

  private async process(
    job: NonNullable<Awaited<ReturnType<SupportClient['claimBot']>>>,
  ): Promise<void> {
    const attempt = new DraftAttemptBudget(job.timeoutMs, {
      maxExternalMs: job.timeoutMs,
      reserveMs: Math.min(1_000, Math.floor(job.timeoutMs / 10)),
    });
    let decision: BotDecision;
    let removeStopListener: () => void = () => undefined;
    const stopped = new Promise<never>((_resolve, reject) => {
      const onStop = () => reject(new Error('BOT_RUNNER_STOPPED'));
      this.stop.signal.addEventListener('abort', onStop, { once: true });
      removeStopListener = () =>
        this.stop.signal.removeEventListener('abort', onStop);
      if (this.stop.signal.aborted) onStop();
    });
    try {
      decision = await Promise.race([
        attempt.run((signal) =>
          this.decide(job, AbortSignal.any([signal, this.stop.signal])),
        ),
        stopped,
      ]);
    } catch (error) {
      if (this.stop.signal.aborted) return;
      this.logger.warn(
        `Bot generation failed (${error instanceof AssistantFailure ? error.code : error instanceof Error ? error.name : 'UnknownError'})`,
      );
      decision = { action: 'handoff', reason: 'provider_error' };
    } finally {
      removeStopListener();
      attempt.dispose();
    }
    await this.support.completeBot({
      ticketId: job.context.ticketId,
      leaseId: job.leaseId,
      decision,
    });
  }

  private async decide(
    job: NonNullable<Awaited<ReturnType<SupportClient['claimBot']>>>,
    signal: AbortSignal,
  ): Promise<BotDecision> {
    const { context } = job;
    const trigger = context.messages.at(-1);
    if (!trigger || trigger.authorRole !== 'customer')
      return { action: 'handoff', reason: 'insufficient_evidence' };
    const turn = deriveConversationTurn(context, job.awaitingConfirmation);
    const input: BotTurnInput = {
      question: turn.question,
      ticket: { subject: context.subject, description: context.description },
      history: turn.history,
      sources: [],
    };

    if (turn.orderNumberAnswered && turn.orderNumber === null)
      return { action: 'clarify', text: orderNumberClarification };
    if (turn.orderNumber !== null || isOrderStatusQuestion(turn.question)) {
      const orderNumber =
        turn.orderNumber ??
        expectedOrderNumber({
          question: turn.question,
          linkedOrderNumber: context.orderNumber,
        });
      if (orderNumber === null)
        return { action: 'clarify', text: orderNumberClarification };
      let result: OrderToolResult;
      try {
        result = await this.support.orderStatus(
          { ticketId: context.ticketId, sourceMessageId: trigger.id },
          orderNumber,
          signal,
        );
      } catch {
        signal.throwIfAborted();
        return { action: 'handoff', reason: 'needs_agent' };
      }
      if ('code' in result)
        return { action: 'handoff', reason: 'insufficient_evidence' };
      return {
        action: 'solution',
        text: `Заказ №${result.orderNumber} ${statusNames[result.status]}.`,
      };
    }

    const sources = await this.knowledge.find(
      this.model,
      turn.retrievalQuery,
      signal,
      true,
    );
    const offered = offeredSourceIds(context, sources);
    input.sources = sources.filter(
      ({ sourceId, text }) =>
        !offered.has(sourceId) &&
        text.trim().length > 0 &&
        text.trim().length <= 3800,
    );
    if (
      job.awaitingConfirmation &&
      declinesSolution(trigger.text) &&
      input.sources.length === 0
    ) {
      return { action: 'continue' };
    }
    return (await this.model.botTurn(input, signal)).decision;
  }
}
