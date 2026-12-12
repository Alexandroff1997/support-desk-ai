import { setTimeout as delay } from 'node:timers/promises';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AssistantTicketContext,
  BotDecision,
  OrderToolResult,
} from '@support-desk/contracts';
import type { AppConfig } from '../../config/env.schema';
import {
  AssistantFailure,
  expectedOrderNumber,
  isOrderStatusQuestion,
  type BotTurnInput,
} from './assistant-model';
import { createAssistantModel } from './configured-model';
import { DraftAttemptBudget } from './draft-attempt';
import { KnowledgeRepository } from './knowledge';
import { SupportClient } from './support-client';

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

export function declinesSolution(text: string): boolean {
  return /^(?:нет(?=$|[\s,.!?])|не помог(?:ло|ла|ли)?(?=$|[\s,.!?])|не реш(?:ено|илось|ил)?(?=$|[\s,.!?])|всё ещё не работает(?=$|[\s,.!?])|не сработал(?:о|а|и)?(?=$|[\s,.!?])|does not help\b|did not help\b|no\b)/iu.test(
    text.trim(),
  );
}

type ContextMessage = AssistantTicketContext['messages'][number];

export interface DerivedBotTurn {
  question: string;
  retrievalQuery: string;
  history: BotTurnInput['history'];
  orderNumber: number | null;
  orderNumberAnswered: boolean;
}

function joinedCustomerMessages(messages: ContextMessage[]): string {
  return messages
    .filter(({ authorRole }) => authorRole === 'customer')
    .map(({ text }) => text.trim())
    .filter(Boolean)
    .join('\n');
}

export function deriveConversationTurn(
  context: AssistantTicketContext,
  awaitingConfirmation: boolean,
): DerivedBotTurn {
  const messages = context.messages.slice(-30);
  const trigger = messages.at(-1);
  if (!trigger)
    return {
      question: '',
      retrievalQuery: '',
      history: [],
      orderNumber: null,
      orderNumberAnswered: false,
    };
  const latestBotIndex = messages.findLastIndex(
    ({ authorRole }) => authorRole === 'bot',
  );
  const latestBot = latestBotIndex >= 0 ? messages[latestBotIndex] : undefined;
  const previousBotIndex =
    latestBotIndex > 0
      ? messages.findLastIndex(
          ({ authorRole }, index) =>
            authorRole === 'bot' && index < latestBotIndex,
        )
      : -1;
  const currentCustomerText = joinedCustomerMessages(
    messages.slice(latestBotIndex + 1),
  );
  const previousCustomerText = joinedCustomerMessages(
    messages.slice(previousBotIndex + 1, latestBotIndex),
  );
  const history = messages.slice(0, -1).map(({ authorRole, text }) => ({
    authorRole,
    text: text.slice(0, 1200),
  }));

  const bareOrderNumber = /^\s*(?:№|#)?\s*\d{1,10}\s*$/u.test(trigger.text);
  const previousIssue = previousCustomerText || context.description;
  if (
    latestBot &&
    !latestBot.botSolution &&
    /номер(?:а)? заказа/iu.test(latestBot.text) &&
    bareOrderNumber &&
    isOrderStatusQuestion(previousIssue)
  ) {
    const orderNumber = expectedOrderNumber({
      question: `Заказ № ${trigger.text}`,
      linkedOrderNumber: null,
    });
    const retrievalQuery = `${context.subject}\n${context.description}\n${previousIssue}`;
    const answer = `Ответ на уточнение: ${trigger.text.trim()}`;
    return {
      question: `${previousIssue}\n${answer}`,
      retrievalQuery,
      history,
      orderNumber,
      orderNumberAnswered: true,
    };
  }

  if (awaitingConfirmation && declinesSolution(trigger.text)) {
    const solutionIndex = messages.findLastIndex(
      (message) => message.authorRole === 'bot' && message.botSolution,
    );
    const issue =
      joinedCustomerMessages(messages.slice(0, solutionIndex)) ||
      context.description;
    return {
      question: `${issue}\nОтвет клиента: ${currentCustomerText || trigger.text}`,
      retrievalQuery: `${context.subject}\n${context.description}\n${issue}`,
      history,
      orderNumber: null,
      orderNumberAnswered: false,
    };
  }

  const isClarifying =
    latestBot &&
    !latestBot.botSolution &&
    (latestBot.text.includes('?') ||
      /уточните|подскажите/iu.test(latestBot.text));
  const question = [
    isClarifying ? previousCustomerText : '',
    currentCustomerText || trigger.text,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    question,
    retrievalQuery: `${context.subject}\n${context.description}\n${question}`,
    history,
    orderNumber: null,
    orderNumberAnswered: false,
  };
}

export function offeredSourceIds(
  context: AssistantTicketContext,
  sources: { sourceId: string; text: string }[],
): Set<string> {
  const botSolutions = context.messages.filter(
    (message) => message.authorRole === 'bot' && message.botSolution,
  );
  return new Set(
    sources
      .filter((source) =>
        botSolutions.some(({ text }) => text.includes(source.text)),
      )
      .map(({ sourceId }) => sourceId),
  );
}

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
