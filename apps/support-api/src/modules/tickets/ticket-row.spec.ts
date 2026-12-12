import { randomUUID } from 'node:crypto';
import { toSummary, toTicket, type TicketRow } from './ticket-row';

it('only exposes handoff details on the agent ticket', () => {
  const row: TicketRow = {
    id: randomUUID(),
    customer_id: randomUUID(),
    assignee_id: null,
    category_id: null,
    order_number: null,
    subject: 'Delivery',
    description: 'Please connect me to an agent',
    status: 'open',
    last_message_seq: 2,
    bot_state: 'waiting_agent',
    bot_confirmation_message_id: null,
    bot_handoff_reason: 'requested',
    bot_handoff_summary: 'Private handoff details',
    created_at: new Date(),
    updated_at: new Date(),
  };

  expect(toSummary(row)).not.toHaveProperty('handoff');
  expect(toTicket(row)).not.toHaveProperty('handoff');
  expect(toTicket(row, 'agent').handoff).toEqual({
    reason: row.bot_handoff_reason,
    summary: row.bot_handoff_summary,
  });
});
