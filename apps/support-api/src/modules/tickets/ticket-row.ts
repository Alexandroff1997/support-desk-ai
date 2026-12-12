import {
  type BotHandoffReason,
  type BotState,
  type Ticket,
  type TicketSummary,
  ticketSchema,
  type User,
} from '@support-desk/contracts';

export type TicketRow = {
  id: string;
  customer_id: string;
  assignee_id: string | null;
  category_id: string | null;
  order_number: number | null;
  subject: string;
  description?: string;
  status: Ticket['status'];
  last_message_seq: number;
  bot_state: BotState | null;
  bot_confirmation_message_id: string | null;
  bot_handoff_reason: BotHandoffReason | null;
  bot_handoff_summary: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

export const ticketColumns = `
  id,
  customer_id,
  assignee_id,
  category_id,
  order_number,
  subject,
  description,
  status,
  last_message_seq,
  bot_state,
  bot_confirmation_message_id,
  bot_handoff_reason,
  bot_handoff_summary,
  created_at,
  updated_at
`;
export const summaryColumns = `
  id,
  customer_id,
  assignee_id,
  category_id,
  order_number,
  subject,
  status,
  bot_state,
  created_at,
  updated_at
`;
export function toTicket(row: TicketRow, role: User['role'] = 'customer'): Ticket {
  return ticketSchema.parse({
    ...toSummary(row),
    description: row.description,
    ...(row.bot_confirmation_message_id ? {
      botConfirmationMessageId: row.bot_confirmation_message_id,
    } : {}),
    ...(role === 'agent' && row.bot_handoff_reason && row.bot_handoff_summary ? {
      handoff: { reason: row.bot_handoff_reason, summary: row.bot_handoff_summary },
    } : {}),
  });
}

export function toSummary(row: TicketRow): TicketSummary {
  return {
    id: row.id,
    customerId: row.customer_id,
    assigneeId: row.assignee_id,
    categoryId: row.category_id,
    orderNumber: row.order_number,
    subject: row.subject,
    status: row.status,
    ...(row.bot_state ? { botState: row.bot_state } : {}),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
