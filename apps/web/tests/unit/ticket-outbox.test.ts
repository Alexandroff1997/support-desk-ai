import { afterEach, expect, it } from 'vitest';
import { createTicketOutbox } from '../../src/features/chat/model/ticket-outbox';
import type { OutgoingMessage } from '../../src/features/chat/model/message-history';

const author = { id: 'author', role: 'customer' } as const;
const outgoing: OutgoingMessage = {
  authorId: author.id,
  authorRole: author.role,
  clientMessageId: '88888888-8888-4888-8888-888888888888',
  createdAt: '2026-12-10T01:30:00.000Z',
  delivery: 'pending',
  text: '  исходный текст\n',
};

afterEach(() => { sessionStorage.clear(); });

it('recovers the exact text and original UUID within the same user and ticket', () => {
  expect(createTicketOutbox('ticket', author).remember(outgoing)).toBe(true);
  expect(createTicketOutbox('ticket', author).restore()).toEqual([{ ...outgoing, delivery: 'failed' }]);
  expect(createTicketOutbox('other-ticket', author).restore()).toEqual([]);
  expect(createTicketOutbox('ticket', { ...author, id: 'other-author' }).restore()).toEqual([]);
});

it('clears only messages confirmed for the same author', () => {
  const outbox = createTicketOutbox('ticket', author);
  outbox.remember(outgoing);
  const message = { ...outgoing, id: 'message', ticketId: 'ticket', seq: 1 };
  outbox.confirm([{ ...message, authorId: 'other-author' }]);
  expect(outbox.restore()).toHaveLength(1);
  outbox.confirm([message]);
  expect(createTicketOutbox('ticket', author).restore()).toEqual([]);
});
