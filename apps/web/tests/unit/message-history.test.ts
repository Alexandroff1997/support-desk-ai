import { describe, expect, it } from 'vitest';
import type { Message, MessageHistoryResponse } from '@support-desk/contracts';
import { createMessageHistory, messageHistoryReducer, type OutgoingMessage } from '../../src/features/chat/model/message-history';

const message = (seq: number): Message => ({
  id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
  ticketId: '00000000-0000-4000-8000-000000000001',
  authorId: '00000000-0000-4000-8000-000000000002',
  authorRole: 'customer',
  clientMessageId: `00000000-0000-4000-8000-${String(seq + 100).padStart(12, '0')}`,
  seq,
  text: `message ${seq}`,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const page = (seqs: number[], previousSeq: number | null = null): MessageHistoryResponse => ({
  items: seqs.map(message),
  previousSeq,
  nextSeq: null,
});

const outgoing = (seq: number): OutgoingMessage => {
  const { authorId, authorRole, clientMessageId, text, createdAt } = message(seq);
  return { authorId, authorRole, clientMessageId, text, createdAt, delivery: 'pending' };
};

describe('messageHistoryReducer', () => {
  it('starts the cursor at the snapshot tail rather than a ticket-wide sequence', () => {
    const state = createMessageHistory(page([8, 9], 8));

    expect(state).toMatchObject({
      messages: [message(8), message(9)],
      cursor: 9,
      previousSeq: 8,
      hasGap: false,
    });
  });

  it('buffers out-of-order messages without showing them or advancing across a gap', () => {
    const state = messageHistoryReducer(createMessageHistory(page([8, 9], 8)), {
      type: 'received',
      messages: [message(12)],
    });

    expect(state.messages.map(({ seq }) => seq)).toEqual([8, 9]);
    expect(state.cursor).toBe(9);
    expect(state.hasGap).toBe(true);
  });

  it('closes a gap from HTTP and websocket deliveries, deduplicating overlaps', () => {
    let state = createMessageHistory(page([8, 9], 8));
    state = messageHistoryReducer(state, { type: 'received', messages: [message(10)] });
    state = messageHistoryReducer(state, { type: 'received', messages: [message(10), message(12)] });
    state = messageHistoryReducer(state, { type: 'received', messages: [message(11), message(12)] });

    expect(state.messages.map(({ seq }) => seq)).toEqual([8, 9, 10, 11, 12]);
    expect(state.cursor).toBe(12);
    expect(state.hasGap).toBe(false);
  });

  it('prepends older pages without changing the live cursor', () => {
    const initial = createMessageHistory(page([8, 9], 8));
    const state = messageHistoryReducer(initial, {
      type: 'older',
      page: page([6, 7], 6),
    });

    expect(state.messages.map(({ seq }) => seq)).toEqual([6, 7, 8, 9]);
    expect(state.cursor).toBe(9);
    expect(state.previousSeq).toBe(6);
    expect(state.hasGap).toBe(false);
  });

  it('uses zero for an empty snapshot', () => {
    expect(createMessageHistory(page([])).cursor).toBe(0);
  });

  it('inserts a pending message immediately and retries with the original UUID and text', () => {
    const original = outgoing(1);
    let state = messageHistoryReducer(createMessageHistory(page([])), { type: 'sendStarted', message: original });
    expect(state.outgoingMessages).toEqual([original]);
    expect(state.cursor).toBe(0);

    state = messageHistoryReducer(state, { type: 'sendFailed', clientMessageId: original.clientMessageId });
    expect(state.outgoingMessages).toEqual([{ ...original, delivery: 'failed' }]);
    state = messageHistoryReducer(state, { type: 'sendRetried', clientMessageId: original.clientMessageId });
    expect(state.outgoingMessages).toEqual([original]);
  });

  it('deduplicates confirmations and ignores a network failure after confirmation', () => {
    const original = outgoing(1);
    let state = messageHistoryReducer(createMessageHistory(page([])), { type: 'sendStarted', message: original });
    state = messageHistoryReducer(state, { type: 'received', messages: [message(1)] });
    state = messageHistoryReducer(state, { type: 'sendFailed', clientMessageId: original.clientMessageId });
    state = messageHistoryReducer(state, { type: 'received', messages: [message(1)] });
    expect(state.outgoingMessages).toEqual([]);
    expect(state.messages).toEqual([message(1)]);
  });

  it('matches a confirmation by author as well as by UUID', () => {
    const original = outgoing(2);
    const otherAuthor = { ...message(1), authorId: 'another-author', clientMessageId: original.clientMessageId };
    let state = messageHistoryReducer(createMessageHistory(page([])), { type: 'sendStarted', message: original });
    state = messageHistoryReducer(state, { type: 'received', messages: [otherAuthor] });
    expect(state.outgoingMessages).toEqual([original]);
    expect(state.messages).toEqual([otherAuthor]);
  });

  it('keeps a confirmed optimistic bubble visible while a gap is being recovered', () => {
    const original = outgoing(2);
    let state = messageHistoryReducer(createMessageHistory(page([])), { type: 'sendStarted', message: original });
    state = messageHistoryReducer(state, { type: 'received', messages: [message(2)] });
    state = messageHistoryReducer(state, { type: 'sendFailed', clientMessageId: original.clientMessageId });
    expect(state.outgoingMessages).toEqual([{ ...original, delivery: 'confirmed' }]);
    expect(state.cursor).toBe(0);
    state = messageHistoryReducer(state, { type: 'received', messages: [message(1)] });
    expect(state.messages).toEqual([message(1), message(2)]);
    expect(state.outgoingMessages).toEqual([]);
  });
});

it('restores interrupted sends as failed and reconciles messages already present in the snapshot', () => {
  const state = messageHistoryReducer(createMessageHistory(page([8, 9], 8)), {
    type: 'restoreOutgoing',
    messages: [outgoing(9), outgoing(10)],
  });
  expect(state.outgoingMessages).toEqual([{ ...outgoing(10), delivery: 'failed' }]);
});

it('clears a restored send when the replay returns a message older than the current history window', () => {
  const state = messageHistoryReducer(createMessageHistory(page([20, 21], 20)), {
    type: 'restoreOutgoing',
    messages: [outgoing(8)],
  });
  const updated = messageHistoryReducer(state, { type: 'received', messages: [message(8)] });
  expect(updated.outgoingMessages).toEqual([]);
  expect(updated.messages).toEqual([message(20), message(21)]);
});
