import type {
  BotHandoffReason,
  BotState,
  Message,
  TicketStatus,
} from '@support-desk/contracts';
import type { EntityManager } from 'typeorm';
import {
  appendMessage,
  enqueueCopilotMessage,
  messageColumns,
  toMessage,
  type MessageRow,
} from '../messages/message-store';
import { botClosingMessage, botHandoffMessage } from './bot-policy';

export interface BotTicketRow {
  id: string;
  customer_id: string;
  assignee_id: string | null;
  status: TicketStatus;
  description: string;
  last_message_seq: number;
  bot_state: BotState | null;
  bot_confirmation_message_id: string | null;
  bot_clarifications: number;
  bot_failed_solutions: number;
  bot_replies: number;
  bot_model_summary: string | null;
  bot_handoff_reason: BotHandoffReason | null;
}

export const botTicketColumns = `
  id, customer_id, assignee_id, status, description, last_message_seq,
  bot_state, bot_confirmation_message_id, bot_clarifications, bot_failed_solutions,
  bot_replies, bot_model_summary, bot_handoff_reason
`;

export async function scheduleBotReply(
  manager: EntityManager,
  ticketId: string,
  debounceMs: number,
  failed: boolean,
): Promise<void> {
  await manager.query(
    `UPDATE support.tickets SET bot_state = 'answering',
       bot_confirmation_message_id = NULL, bot_lease_id = NULL, bot_lease_until = NULL,
       bot_due_at = clock_timestamp() + $2::integer * interval '1 millisecond',
       bot_failed_solutions = bot_failed_solutions + $3::integer
     WHERE id = $1`,
    [ticketId, debounceMs, Number(failed)],
  );
}

export async function closeBotTicket(
  manager: EntityManager,
  ticketId: string,
  seq: number,
): Promise<Message> {
  await manager.query(
    `UPDATE support.tickets SET status = 'closed', bot_state = 'closed',
       bot_confirmation_message_id = NULL, bot_due_at = NULL,
       bot_lease_id = NULL, bot_lease_until = NULL, bot_model_summary = NULL
     WHERE id = $1`,
    [ticketId],
  );
  return appendMessage(manager, ticketId, seq, {
    authorRole: 'bot',
    text: botClosingMessage,
  });
}

export async function transferToAgent(
  manager: EntityManager,
  ticket: Pick<BotTicketRow, 'id' | 'description' | 'bot_model_summary'>,
  seq: number,
  reason: BotHandoffReason,
): Promise<Message> {
  const recent = await manager.query<MessageRow[]>(
    `SELECT ${messageColumns} FROM support.messages
      WHERE ticket_id = $1 AND author_role = 'customer'
      ORDER BY seq DESC LIMIT 4`,
    [ticket.id],
  );
  const solutions = await manager.query<{ text: string }[]>(
    `SELECT text FROM support.messages
      WHERE ticket_id = $1 AND bot_solution
      ORDER BY seq`,
    [ticket.id],
  );
  const updates = recent
    .slice()
    .reverse()
    .filter((message) => message.seq > 1);
  const summary = [
    ticket.bot_model_summary && `Резюме ИИ\n${ticket.bot_model_summary}`,
    `Описание клиента\n${ticket.description.slice(0, 1700)}`,
    updates.length &&
      `Последние сообщения клиента\n${updates.map(({ text }) => `• ${text.slice(0, 350)}`).join('\n')}`,
    solutions.length &&
      `Предложенные решения\n${solutions.map(({ text }) => `• ${text.slice(0, 350)}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  await manager.query(
    `UPDATE support.tickets SET bot_state = 'waiting_agent', bot_confirmation_message_id = NULL,
       bot_due_at = NULL, bot_lease_id = NULL, bot_lease_until = NULL, bot_model_summary = NULL,
       bot_handoff_reason = $2, bot_handoff_summary = $3
     WHERE id = $1`,
    [ticket.id, reason, summary],
  );
  const message = await appendMessage(manager, ticket.id, seq, {
    authorRole: 'system',
    text: botHandoffMessage,
  });
  if (recent[0]) await enqueueCopilotMessage(manager, toMessage(recent[0]));
  return message;
}
