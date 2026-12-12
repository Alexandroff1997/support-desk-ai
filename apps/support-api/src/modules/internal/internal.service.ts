import { Injectable } from '@nestjs/common';
import {
  type AssistantTicketContext,
  orderToolResultSchema,
  type OrderToolResult,
} from '@support-desk/contracts';
import { PgService } from '../../platform/db/pg.service';
import { loadAssistantContext } from '../conversation/assistant-context';

@Injectable()
export class InternalService {
  constructor(private readonly pg: PgService) {}

  async getTicketContext(
    ticketId: string,
    sourceMessageId: string,
  ): Promise<AssistantTicketContext> {
    const db = await this.pg.getDataSource();
    return db.transaction('REPEATABLE READ', (manager) =>
      loadAssistantContext(manager, ticketId, sourceMessageId),
    );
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
