import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  kafkaMessageCreatedSchema,
  kafkaTopics,
  type CreateMessageRequest,
  type Message,
  type MessageHistoryQuery,
  type MessageHistoryResponse,
  type TicketStatus,
  type User,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';
import { PgService } from '../../platform/db/pg.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

interface TicketRow {
  assignee_id: string | null;
  status: TicketStatus;
  last_message_seq: number;
}

interface MessageRow extends Omit<Message, 'createdAt'> {
  createdAt: Date;
}

const messageColumns = `
  id, ticket_id AS "ticketId", author_id AS "authorId", author_role AS "authorRole",
  client_message_id AS "clientMessageId", seq, text, created_at AS "createdAt"
`;

function toMessage(row: MessageRow): Message {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

@Injectable()
export class MessagesService {
  constructor(
    private readonly pg: PgService,
    private readonly realtime: RealtimeGateway,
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

      const seq = ticket.last_message_seq + 1;
      await manager.query(
        'UPDATE support.tickets SET last_message_seq = $2, updated_at = clock_timestamp() WHERE id = $1',
        [ticketId, seq],
      );
      const [row] = await manager.query<MessageRow[]>(
        `INSERT INTO support.messages (ticket_id, author_id, author_role, client_message_id, seq, text)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${messageColumns}`,
        [ticketId, user.id, user.role, input.clientMessageId, seq, input.text],
      );
      const message = toMessage(row);
      const { id, authorId, authorRole, text, createdAt } = message;
      const event = kafkaMessageCreatedSchema.parse({
        eventId: randomUUID(),
        ticketId: message.ticketId,
        version: 1,
        occurredAt: createdAt,
        payload: { id, authorId, authorRole, text, createdAt },
      });
      await manager.query(
        'INSERT INTO support.outbox (event_id, topic, event_key, payload) VALUES ($1, $2, $3, $4)',
        [event.eventId, kafkaTopics.messageCreated, event.ticketId, event],
      );
      return { message, created: true };
    });
    if (result.created) this.realtime.publishMessage(result.message);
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
  ): Promise<TicketRow> {
    const [ticket] = await manager.query<TicketRow[]>(
      `SELECT assignee_id, status, last_message_seq FROM support.tickets
       WHERE id = $1 AND ($2 = 'agent' OR customer_id = $3) ${lock ? 'FOR UPDATE' : ''}`,
      [ticketId, user.role, user.id],
    );
    if (!ticket) throw new NotFoundException();
    return ticket;
  }
}
