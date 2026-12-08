import { Injectable, NotFoundException } from '@nestjs/common';
import {
  assistantTicketContextSchema,
  type AssistantTicketContext,
  type Message,
  orderToolResultSchema,
  type OrderToolResult,
} from '@support-desk/contracts';
import { PgService } from '../../platform/db/pg.service';

interface ContextTicketRow {
  id: string;
  subject: string;
  description: string;
  orderNumber: number | null;
  triggerSeq: number;
}

interface InternalMessageRow extends Omit<Message, 'createdAt'> {
  createdAt: Date | string;
}

@Injectable()
export class InternalService {
  constructor(private readonly pg: PgService) {}

  async getTicketContext(
    ticketId: string,
    sourceMessageId: string,
  ): Promise<AssistantTicketContext> {
    const db = await this.pg.getDataSource();
    return db.transaction('REPEATABLE READ', async (manager) => {
      const [ticket] = await manager.query<ContextTicketRow[]>(
        `SELECT t.id, t.subject, t.description,
                t.order_number AS "orderNumber", m.seq AS "triggerSeq"
           FROM support.tickets t
           JOIN support.messages m ON m.ticket_id = t.id
          WHERE t.id = $1 AND m.id = $2`,
        [ticketId, sourceMessageId],
      );
      if (!ticket) throw new NotFoundException();

      const messages = await manager.query<InternalMessageRow[]>(
        `SELECT id, ticket_id AS "ticketId", author_id AS "authorId",
                author_role AS "authorRole", client_message_id AS "clientMessageId",
                seq, text, created_at AS "createdAt"
           FROM support.messages
          WHERE ticket_id = $1 AND seq <= $2
          ORDER BY seq DESC
          LIMIT 30`,
        [ticketId, ticket.triggerSeq],
      );
      messages.reverse();
      return assistantTicketContextSchema.parse({
        ticketId: ticket.id,
        subject: ticket.subject,
        description: ticket.description,
        orderNumber: ticket.orderNumber,
        triggerSeq: ticket.triggerSeq,
        messages: messages.map((message) => ({
          ...message,
          createdAt: new Date(message.createdAt).toISOString(),
        })),
      });
    });
  }

  async getOrderStatus(
    ticketId: string,
    sourceMessageId: string,
    orderNumber: number,
  ): Promise<OrderToolResult> {
    const db = await this.pg.getDataSource();
    const rows = await db.query<{ status: string }[]>(
      `SELECT o.status
         FROM support.tickets t
         JOIN support.messages m ON m.ticket_id = t.id AND m.id = $2
         JOIN support.orders o
           ON o.number = $3 AND o.customer_id = t.customer_id
        WHERE t.id = $1`,
      [ticketId, sourceMessageId, orderNumber],
    );
    return rows[0]
      ? orderToolResultSchema.parse({ orderNumber, status: rows[0].status })
      : { code: 'ORDER_NOT_FOUND' };
  }
}
