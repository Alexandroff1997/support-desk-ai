import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateMessageRequest,
  type Message,
  type MessageHistoryQuery,
  type MessageHistoryResponse,
  type User,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';
import { PgService } from '../../platform/db/pg.service';
import { isBotActive } from '../conversation/bot-policy';
import { BotService } from '../bot/bot.service';
import { botTicketColumns, type BotTicketRow } from '../conversation/bot-store';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { appendMessage, enqueueCopilotMessage, messageColumns, toMessage, type MessageRow } from '../conversation/message-store';

@Injectable()
export class MessagesService {
  constructor(
    private readonly pg: PgService,
    private readonly realtime: RealtimeGateway,
    private readonly bot: BotService,
  ) {}

  async create(
    user: User,
    ticketId: string,
    input: CreateMessageRequest,
  ): Promise<Message> {
    const db = await this.pg.getDataSource();
    const result = await db.transaction(async (manager) => {
      const ticket = await this.getTicket(manager, ticketId, user, true);
      const [existing] = await manager.query<MessageRow[]>(
        `SELECT ${messageColumns} FROM support.messages
         WHERE ticket_id = $1 AND author_id = $2 AND client_message_id = $3`,
        [ticketId, user.id, input.clientMessageId],
      );
      if (existing) {
        if (existing.text !== input.text) {
          throw new ConflictException({
            code: 'CONFLICT',
            message: 'clientMessageId already exists with a different text',
          });
        }
        return { message: toMessage(existing), created: false };
      }
      if (user.role === 'agent' && ticket.assignee_id !== user.id) {
        throw new ForbiddenException();
      }
      if (ticket.status === 'closed') {
        throw new ConflictException({
          code: 'CONFLICT',
          message: 'Ticket is closed',
        });
      }

      const message = await appendMessage(manager, ticketId, ticket.last_message_seq + 1, {
        authorId: user.id,
        authorRole: user.role,
        clientMessageId: input.clientMessageId,
        text: input.text,
      });
      if (user.role === 'customer' && isBotActive(ticket.bot_state)) {
        const transition = await this.bot.handleCustomerMessage(manager, ticket, message);
        return { message, created: true, transition };
      }
      await enqueueCopilotMessage(manager, message);
      return { message, created: true };
    });
    if (result.created) this.realtime.publishMessage(result.message);
    if (result.transition) this.bot.publish(ticketId, result.transition);
    return result.message;
  }

  async history(
    user: User,
    ticketId: string,
    query: MessageHistoryQuery,
  ): Promise<MessageHistoryResponse> {
    const db = await this.pg.getDataSource();
    return db.transaction('REPEATABLE READ', async (manager) => {
      const ticket = await this.getTicket(manager, ticketId, user);
      const forward = query.afterSeq !== undefined;
      const rows = await manager.query<MessageRow[]>(
        `SELECT ${messageColumns} FROM support.messages
         WHERE ticket_id = $1 AND ($2::integer IS NULL OR seq ${forward ? '>' : '<'} $2)
         ORDER BY seq ${forward ? 'ASC' : 'DESC'} LIMIT $3`,
        [ticketId, query.afterSeq ?? query.beforeSeq ?? null, query.limit],
      );
      if (!forward) rows.reverse();
      const first = rows[0]?.seq;
      const last = rows.at(-1)?.seq;
      return {
        items: rows.map(toMessage),
        previousSeq: first !== undefined && first > 1 ? first : null,
        nextSeq:
          last !== undefined && last < ticket.last_message_seq ? last : null,
      };
    });
  }

  private async getTicket(
    manager: EntityManager,
    ticketId: string,
    user: User,
    lock = false,
  ): Promise<BotTicketRow> {
    const [ticket] = await manager.query<BotTicketRow[]>(
      `SELECT ${botTicketColumns} FROM support.tickets
       WHERE id = $1 AND ($2 = 'agent' OR customer_id = $3) ${lock ? 'FOR UPDATE' : ''}`,
      [ticketId, user.role, user.id],
    );
    if (!ticket) throw new NotFoundException();
    return ticket;
  }
}
