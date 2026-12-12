import { randomUUID } from 'node:crypto';
import {
  kafkaMessageCreatedSchema,
  kafkaTopics,
  type Message,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';

export interface MessageRow extends Omit<Message, 'createdAt' | 'botSolution'> {
  createdAt: Date | string;
  botSolution: boolean;
}

export const messageColumns = `
  id, ticket_id AS "ticketId",
  COALESCE(author_id, CASE author_role
    WHEN 'bot' THEN '00000000-0000-4000-8000-000000000001'::uuid
    WHEN 'system' THEN '00000000-0000-4000-8000-000000000002'::uuid
  END) AS "authorId",
  author_role AS "authorRole", client_message_id AS "clientMessageId",
  seq, text, created_at AS "createdAt", bot_solution AS "botSolution"
`;

export function toMessage({
  createdAt,
  botSolution,
  ...row
}: MessageRow): Message {
  return {
    ...row,
    createdAt: new Date(createdAt).toISOString(),
    ...(botSolution ? { botSolution: true } : {}),
  };
}

interface AppendMessageInput {
  authorId?: string;
  authorRole: Message['authorRole'];
  clientMessageId?: string;
  text: string;
  botSolution?: boolean;
}

// The caller holds the ticket row lock and passes the next sequence number.
export async function appendMessage(
  manager: EntityManager,
  ticketId: string,
  seq: number,
  input: AppendMessageInput,
): Promise<Message> {
  const [row] = await manager.query<MessageRow[]>(
    `INSERT INTO support.messages
       (ticket_id, author_id, author_role, client_message_id, seq, text, bot_solution)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${messageColumns}`,
    [
      ticketId,
      input.authorId ?? null,
      input.authorRole,
      input.clientMessageId ?? randomUUID(),
      seq,
      input.text,
      input.botSolution ?? false,
    ],
  );
  await manager.query(
    'UPDATE support.tickets SET last_message_seq = $2, updated_at = clock_timestamp() WHERE id = $1',
    [ticketId, seq],
  );
  return toMessage(row);
}

export async function enqueueCopilotMessage(
  manager: EntityManager,
  message: Message,
): Promise<void> {
  const { id, authorId, authorRole, text, createdAt, ticketId } = message;
  const event = kafkaMessageCreatedSchema.parse({
    eventId: randomUUID(),
    ticketId,
    version: 1,
    occurredAt: createdAt,
    payload: { id, authorId, authorRole, text, createdAt },
  });
  await manager.query(
    'INSERT INTO support.outbox (event_id, topic, event_key, payload) VALUES ($1, $2, $3, $4)',
    [event.eventId, kafkaTopics.messageCreated, event.ticketId, event],
  );
}
