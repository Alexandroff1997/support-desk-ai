import { NotFoundException } from '@nestjs/common';
import {
  assistantTicketContextSchema,
  type AssistantTicketContext,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';
import { messageColumns, toMessage, type MessageRow } from './message-store';

interface ContextTicketRow {
  id: string;
  subject: string;
  description: string;
  orderNumber: number | null;
  triggerSeq: number;
}

export async function loadAssistantContext(
  manager: EntityManager,
  ticketId: string,
  sourceMessageId: string | null,
): Promise<AssistantTicketContext> {
  const [ticket] = await manager.query<ContextTicketRow[]>(
    `SELECT t.id, t.subject, t.description,
            t.order_number AS "orderNumber", m.seq AS "triggerSeq"
       FROM support.tickets t
       JOIN support.messages m ON m.ticket_id = t.id
      WHERE t.id = $1 AND
        CASE WHEN $2::uuid IS NULL THEN m.seq = t.last_message_seq ELSE m.id = $2 END`,
    [ticketId, sourceMessageId],
  );
  if (!ticket) throw new NotFoundException();

  const messages = await manager.query<MessageRow[]>(
    `SELECT ${messageColumns}
       FROM support.messages
      WHERE ticket_id = $1 AND seq <= $2
      ORDER BY seq DESC
      LIMIT 30`,
    [ticketId, ticket.triggerSeq],
  );
  return assistantTicketContextSchema.parse({
    ticketId: ticket.id,
    subject: ticket.subject,
    description: ticket.description,
    orderNumber: ticket.orderNumber,
    triggerSeq: ticket.triggerSeq,
    messages: messages.reverse().map(toMessage),
  });
}
