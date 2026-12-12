import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  BotActionRequest,
  BotClaimResponse,
  BotCompleteRequest,
  BotHandoffReason,
  Message,
  Ticket,
  User,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';
import type { AppConfig } from '../../config/env.schema';
import { PgService } from '../../platform/db/pg.service';
import { loadAssistantContext } from '../conversation/assistant-context';
import { appendMessage } from '../conversation/message-store';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TicketsService } from '../tickets/tickets.service';
import {
  botConfirmationQuestion,
  botIntroduction,
  classifyBotMessage,
  isBotActive,
  rejectBotDecision,
} from '../conversation/bot-policy';
import {
  botTicketColumns,
  closeBotTicket,
  scheduleBotReply,
  transferToAgent,
  type BotTicketRow,
} from '../conversation/bot-store';

type Transition = {
  messages?: Message[];
  reason?: BotHandoffReason;
  closed?: true;
};

@Injectable()
export class BotService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BotService.name);
  private readonly enabled: boolean;
  private readonly timeoutMs: number;
  private readonly debounceMs: number;
  private readonly limits: Parameters<typeof rejectBotDecision>[2];
  private sweepTimer?: NodeJS.Timeout;
  private sweepInFlight?: Promise<void>;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly pg: PgService,
    private readonly tickets: TicketsService,
    private readonly realtime: RealtimeGateway,
  ) {
    this.enabled = config.get('AI_FIRST_LINE_ENABLED', { infer: true });
    this.timeoutMs = config.get('AI_BOT_TIMEOUT_MS', { infer: true });
    this.debounceMs = config.get('AI_BOT_DEBOUNCE_MS', { infer: true });
    this.limits = {
      maxClarifications: config.get('AI_BOT_MAX_CLARIFICATIONS', {
        infer: true,
      }),
      maxFailedSolutions: config.get('AI_BOT_MAX_FAILED_SOLUTIONS', {
        infer: true,
      }),
      maxReplies: config.get('AI_BOT_MAX_REPLIES', { infer: true }),
    };
  }

  onApplicationBootstrap(): void {
    const sweep = () => {
      if (this.sweepInFlight) return;
      this.sweepInFlight = this.sweepExpired()
        .catch(() =>
          this.logger.warn('Could not sweep first-line support tickets'),
        )
        .finally(() => {
          this.sweepInFlight = undefined;
        });
    };
    this.sweepTimer = setInterval(sweep, this.enabled ? 1_000 : 5_000).unref();
    sweep();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.sweepTimer);
    await this.sweepInFlight;
  }

  async handleCustomerMessage(
    manager: EntityManager,
    ticket: BotTicketRow,
    message: Message,
  ): Promise<Transition> {
    const intent = classifyBotMessage(
      message.text,
      ticket.bot_state === 'awaiting_confirmation',
    );
    return this.handleInput(manager, ticket, message.seq, intent);
  }

  async action(
    user: User,
    ticketId: string,
    input: BotActionRequest,
  ): Promise<Ticket> {
    if (user.role !== 'customer') throw new ForbiddenException();
    const db = await this.pg.getDataSource();
    const transition = await db.transaction(
      async (manager): Promise<Transition | null> => {
        const [ticket] = await manager.query<BotTicketRow[]>(
          `SELECT ${botTicketColumns} FROM support.tickets
          WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
          [ticketId, user.id],
        );
        if (!ticket) throw new NotFoundException();

        if (input.action === 'handoff') {
          if (ticket.bot_handoff_reason) return null;
          if (!isBotActive(ticket.bot_state)) throw new ConflictException();
          if (
            input.messageId &&
            ticket.bot_confirmation_message_id !== input.messageId
          ) {
            throw new ConflictException();
          }
          return this.handoff(
            manager,
            ticket,
            ticket.last_message_seq + 1,
            'requested',
          );
        }

        const [used] = await manager.query<{ action: string }[]>(
          `SELECT bot_action AS action FROM support.messages
          WHERE ticket_id = $1 AND id = $2 AND bot_action IS NOT NULL`,
          [ticketId, input.messageId],
        );
        if (used?.action === input.action) return null;
        if (
          used ||
          ticket.bot_state !== 'awaiting_confirmation' ||
          ticket.bot_confirmation_message_id !== input.messageId
        )
          throw new ConflictException();

        await manager.query(
          'UPDATE support.messages SET bot_action = $3 WHERE ticket_id = $1 AND id = $2',
          [ticketId, input.messageId, input.action],
        );
        const customerMessage = await appendMessage(
          manager,
          ticketId,
          ticket.last_message_seq + 1,
          {
            authorId: user.id,
            authorRole: 'customer',
            text:
              input.action === 'confirm'
                ? 'Да, вопрос решён.'
                : 'Нет, не помогло.',
          },
        );
        const result = await this.handleInput(
          manager,
          ticket,
          customerMessage.seq,
          input.action,
        );
        return {
          ...result,
          messages: [customerMessage, ...(result.messages ?? [])],
        };
      },
    );
    if (transition) this.publish(ticketId, transition);
    return this.tickets.get(user, ticketId);
  }

  async claim(): Promise<BotClaimResponse> {
    if (!this.enabled) return { job: null };
    const db = await this.pg.getDataSource();
    return db.transaction(async (manager) => {
      const [ticket] = await manager.query<
        { id: string; bot_failed_solutions: number }[]
      >(
        `SELECT id, bot_failed_solutions FROM support.tickets
          WHERE bot_state = 'answering' AND bot_lease_id IS NULL
            AND bot_due_at <= clock_timestamp()
            AND bot_due_at + $1::integer * interval '1 millisecond' > clock_timestamp()
          ORDER BY bot_due_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
        [this.timeoutMs],
      );
      if (!ticket) return { job: null };
      const context = await loadAssistantContext(manager, ticket.id, null);
      const leaseId = randomUUID();
      await manager.query(
        `UPDATE support.tickets SET bot_lease_id = $2,
           bot_lease_until = clock_timestamp() + $3::integer * interval '1 millisecond'
         WHERE id = $1`,
        [ticket.id, leaseId, this.timeoutMs],
      );
      const lastBotMessage = context.messages.findLast(
        ({ authorRole }) => authorRole === 'bot',
      );
      return {
        job: {
          leaseId,
          timeoutMs: this.timeoutMs,
          context,
          failedSolutions: ticket.bot_failed_solutions,
          awaitingConfirmation: lastBotMessage?.botSolution === true,
        },
      };
    });
  }

  async complete({
    ticketId,
    leaseId,
    decision,
  }: BotCompleteRequest): Promise<void> {
    const db = await this.pg.getDataSource();
    const transition = await db.transaction(
      async (manager): Promise<Transition | null> => {
        const [ticket] = await manager.query<BotTicketRow[]>(
          `WITH locked AS MATERIALIZED (
            SELECT ${botTicketColumns}, bot_lease_until FROM support.tickets
            WHERE id = $1 AND bot_state = 'answering' AND bot_lease_id = $2
            FOR UPDATE
          )
          SELECT * FROM locked WHERE bot_lease_until > clock_timestamp()`,
          [ticketId, leaseId],
        );
        if (!ticket) return null;

        const seq = ticket.last_message_seq + 1;
        const reason = this.enabled
          ? rejectBotDecision(
              decision,
              {
                clarifications: ticket.bot_clarifications,
                failedSolutions: ticket.bot_failed_solutions,
                replies: ticket.bot_replies,
              },
              this.limits,
            )
          : 'disabled';
        if (decision.summary && this.enabled)
          ticket.bot_model_summary = decision.summary;
        if (reason) return this.handoff(manager, ticket, seq, reason);
        if (decision.action !== 'solution' && decision.action !== 'clarify')
          return null;

        const solution = decision.action === 'solution';
        const body = solution
          ? `${decision.text}\n\n${botConfirmationQuestion}`
          : decision.text;
        const firstReply = `${botIntroduction}\n\n${body}`;
        const [duplicate] = await manager.query<{ id: string }[]>(
          `SELECT id FROM support.messages
          WHERE ticket_id = $1 AND author_role = 'bot' AND text IN ($2, $3) LIMIT 1`,
          [ticketId, body, firstReply],
        );
        if (duplicate)
          return this.handoff(manager, ticket, seq, 'insufficient_evidence');

        const message = await appendMessage(manager, ticketId, seq, {
          authorRole: 'bot',
          text: ticket.bot_replies === 0 ? firstReply : body,
          botSolution: solution,
        });
        await manager.query(
          `UPDATE support.tickets SET bot_state = $2, bot_confirmation_message_id = $3,
           bot_clarifications = CASE WHEN $4 THEN 0 ELSE bot_clarifications + 1 END,
           bot_replies = bot_replies + 1, bot_model_summary = $5,
           bot_due_at = NULL, bot_lease_id = NULL, bot_lease_until = NULL
         WHERE id = $1`,
          [
            ticketId,
            solution ? 'awaiting_confirmation' : 'waiting_customer',
            solution ? message.id : null,
            solution,
            ticket.bot_model_summary,
          ],
        );
        return { messages: [message] };
      },
    );
    if (transition) this.publish(ticketId, transition);
  }

  publish(ticketId: string, transition: Transition): void {
    for (const message of transition.messages ?? [])
      this.realtime.publishMessage(message);
    this.realtime.publishTicketStatus(ticketId, Boolean(transition.reason));
    if (transition.reason || transition.closed) {
      this.logger.log({
        event: transition.reason ? 'bot_handoff' : 'bot_resolved',
        ticketId,
        reason: transition.reason,
      });
    }
  }

  private async handleInput(
    manager: EntityManager,
    ticket: BotTicketRow,
    lastSeq: number,
    intent: ReturnType<typeof classifyBotMessage>,
  ): Promise<Transition> {
    if (intent === 'handoff')
      return this.handoff(manager, ticket, lastSeq + 1, 'requested');
    if (!this.enabled)
      return this.handoff(manager, ticket, lastSeq + 1, 'disabled');
    if (intent === 'confirm') {
      const message = await closeBotTicket(manager, ticket.id, lastSeq + 1);
      return { messages: [message], closed: true };
    }
    const failed = intent === 'continue';
    const failures = ticket.bot_failed_solutions + Number(failed);
    if (failures >= this.limits.maxFailedSolutions) {
      await manager.query(
        'UPDATE support.tickets SET bot_failed_solutions = $2 WHERE id = $1',
        [ticket.id, failures],
      );
      return this.handoff(manager, ticket, lastSeq + 1, 'solution_limit');
    }
    if (ticket.bot_replies >= this.limits.maxReplies) {
      return this.handoff(manager, ticket, lastSeq + 1, 'reply_limit');
    }
    await scheduleBotReply(manager, ticket.id, this.debounceMs, failed);
    return {};
  }

  private async handoff(
    manager: EntityManager,
    ticket: BotTicketRow,
    seq: number,
    reason: BotHandoffReason,
  ): Promise<Transition> {
    const message = await transferToAgent(manager, ticket, seq, reason);
    return { messages: [message], reason };
  }

  private async sweepExpired(): Promise<void> {
    const db = await this.pg.getDataSource();
    const reason = this.enabled ? 'provider_error' : 'disabled';
    const results = await db.transaction(async (manager) => {
      const tickets = await manager.query<BotTicketRow[]>(
        `SELECT ${botTicketColumns} FROM support.tickets
          WHERE (
            $1::boolean AND bot_state = 'answering'
            AND COALESCE(bot_lease_until, bot_due_at + $2::integer * interval '1 millisecond') <= clock_timestamp()
          ) OR (
            NOT $1::boolean AND bot_state IN ('answering', 'waiting_customer', 'awaiting_confirmation')
          )
          ORDER BY bot_due_at, id LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [this.enabled, this.timeoutMs],
      );
      const transitions: [string, Transition][] = [];
      for (const ticket of tickets) {
        transitions.push([
          ticket.id,
          await this.handoff(
            manager,
            ticket,
            ticket.last_message_seq + 1,
            reason,
          ),
        ]);
      }
      return transitions;
    });
    for (const [ticketId, transition] of results)
      this.publish(ticketId, transition);
  }
}
