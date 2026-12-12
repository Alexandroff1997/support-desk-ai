const assert = require('node:assert/strict');
const test = require('node:test');

const contracts = require('../dist');
const fixtures = require('./fixtures.cjs');

const valid = (schema, value) => schema.safeParse(value).success;

test('exports the opaque session cookie name and validates API errors', () => {
  assert.equal(contracts.sessionCookieName, 'sid');
  assert.equal(valid(contracts.apiErrorSchema, fixtures.apiError), true);
  assert.equal(
    valid(contracts.apiErrorSchema, { ...fixtures.apiError, code: 'UNKNOWN' }),
    false,
  );
  assert.equal(
    valid(contracts.apiErrorSchema, { ...fixtures.apiError, detail: 'extra' }),
    false,
  );
});

test('validates login, user, and authentication response fixtures strictly', () => {
  const login = { email: fixtures.user.email, password: ' raw password ' };
  assert.equal(valid(contracts.loginRequestSchema, login), true);
  assert.equal(
    contracts.loginRequestSchema.parse(login).password,
    login.password,
  );
  assert.equal(
    valid(contracts.loginRequestSchema, { ...login, unexpected: true }),
    false,
  );
  assert.equal(
    valid(contracts.loginRequestSchema, { ...login, password: '' }),
    false,
  );
  assert.equal(valid(contracts.userSchema, fixtures.user), true);
  assert.equal(
    valid(contracts.userSchema, { ...fixtures.user, role: 'admin' }),
    false,
  );
  assert.equal(
    valid(contracts.meResponseSchema, { user: fixtures.user }),
    true,
  );
  assert.equal(
    valid(contracts.loginResponseSchema, { user: fixtures.user }),
    true,
  );
  assert.equal(
    valid(contracts.userSchema, { ...fixtures.user, id: 'not-a-uuid' }),
    false,
  );
});

test('validates ticket payloads, trims create input, and rejects invalid statuses and extras', () => {
  assert.equal(
    valid(contracts.ticketSummarySchema, fixtures.ticketSummary),
    true,
  );
  assert.equal(
    valid(contracts.ticketSchema, {
      ...fixtures.ticketSummary,
      description: 'Details',
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketSummarySchema, {
      ...fixtures.ticketSummary,
      status: 'pending',
    }),
    false,
  );
  assert.equal(
    valid(contracts.ticketSummarySchema, {
      ...fixtures.ticketSummary,
      extra: true,
    }),
    false,
  );
  assert.equal(
    valid(contracts.ticketSummarySchema, {
      ...fixtures.ticketSummary,
      assigneeId: null,
    }),
    true,
  );

  const created = contracts.createTicketRequestSchema.parse({
    subject: '  Help  ',
    description: '  More info  ',
  });
  assert.deepEqual(created, { subject: 'Help', description: 'More info' });
  const identifiedCreate = contracts.createTicketRequestSchema.parse({
    subject: 'Help',
    description: 'More info',
    clientRequestId: fixtures.ticketSummary.id,
  });
  assert.equal(identifiedCreate.clientRequestId, fixtures.ticketSummary.id);
  assert.equal(
    valid(contracts.createTicketRequestSchema, {
      subject: 'Help',
      description: 'More info',
      clientRequestId: 'not-a-uuid',
    }),
    false,
  );
  assert.equal(
    valid(contracts.createTicketRequestSchema, {
      subject: 'Okay',
      description: 'Text',
      extra: 1,
    }),
    false,
  );
  assert.equal(
    valid(contracts.ticketParamsSchema, {
      ticketId: fixtures.ticketSummary.id,
    }),
    true,
  );
  assert.equal(valid(contracts.ticketParamsSchema, { ticketId: 'bad' }), false);
});

test('parses canonical decimal limits, applies the default, and rejects other query encodings', () => {
  assert.equal(contracts.ticketListQuerySchema.parse({}).limit, 20);
  assert.equal(contracts.ticketListQuerySchema.parse({ limit: '1' }).limit, 1);
  assert.equal(contracts.ticketListQuerySchema.parse({ limit: '7' }).limit, 7);
  assert.equal(
    contracts.ticketListQuerySchema.parse({ limit: 100 }).limit,
    100,
  );
  for (const limit of [
    '1e2',
    ' 2',
    '1\n',
    '',
    '02',
    '0',
    '101',
    ['2'],
    0,
    101,
    1.5,
  ]) {
    assert.equal(
      valid(contracts.ticketListQuerySchema, { limit }),
      false,
      `accepted limit ${JSON.stringify(limit)}`,
    );
  }
  assert.deepEqual(
    contracts.ticketListQuerySchema.parse({
      status: 'resolved',
      cursor: fixtures.ticketSummary.id,
    }),
    {
      status: 'resolved',
      cursor: fixtures.ticketSummary.id,
      limit: 20,
    },
  );
});

test('validates ticket list response shape', () => {
  assert.equal(
    valid(contracts.ticketListResponseSchema, {
      items: [fixtures.ticketSummary],
      nextCursor: null,
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketListResponseSchema, {
      items: [],
      nextCursor: fixtures.ticketSummary.id,
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketListResponseSchema, { items: [], nextCursor: 'bad' }),
    false,
  );
  assert.equal(
    valid(contracts.ticketListResponseSchema, {
      items: [],
      nextCursor: null,
      extra: true,
    }),
    false,
  );
});

test('validates messages and trims create-message text', () => {
  assert.equal(valid(contracts.messageSchema, fixtures.message), true);
  const { clientMessageId } = fixtures.message;
  assert.equal(
    valid(contracts.messageSchema, {
      ...fixtures.message,
      createdAt: '2026-12-08T10:02:00+00:00',
    }),
    false,
  );
  assert.deepEqual(
    contracts.createMessageRequestSchema.parse({
      clientMessageId,
      text: '  Hello  ',
    }),
    { clientMessageId, text: 'Hello' },
  );
  assert.equal(
    valid(contracts.createMessageRequestSchema, {
      clientMessageId,
      text: 'Hello',
      extra: true,
    }),
    false,
  );
});

test('requires mutually exclusive history cursors and validates response cursors', () => {
  assert.equal(valid(contracts.messageHistoryQuerySchema, {}), true);
  assert.equal(
    valid(contracts.messageHistoryQuerySchema, { beforeSeq: '1' }),
    true,
  );
  assert.equal(
    valid(contracts.messageHistoryQuerySchema, { afterSeq: '0' }),
    true,
  );
  assert.equal(
    valid(contracts.messageHistoryQuerySchema, {
      beforeSeq: '1',
      afterSeq: '0',
    }),
    false,
  );
  assert.equal(
    valid(contracts.messageHistoryQuerySchema, { beforeSeq: 'bad' }),
    false,
  );
  assert.equal(
    valid(contracts.messageHistoryQuerySchema, {
      cursor: fixtures.ticketSummary.id,
    }),
    false,
  );
  assert.equal(
    valid(contracts.messageHistoryResponseSchema, {
      items: [fixtures.message],
      previousSeq: null,
      nextSeq: fixtures.message.seq,
    }),
    true,
  );
  assert.equal(
    valid(contracts.messageHistoryResponseSchema, {
      items: [],
      previousSeq: 'bad',
      nextSeq: null,
    }),
    false,
  );
});

test('validates nullable draft response and strict draft fields', () => {
  assert.equal(valid(contracts.draftSchema, fixtures.draft), true);
  assert.equal(
    valid(contracts.draftSchema, { ...fixtures.draft, attachment: {} }),
    false,
  );
  assert.equal(
    valid(contracts.draftResponseSchema, { draft: fixtures.draft }),
    true,
  );
  assert.equal(valid(contracts.draftResponseSchema, { draft: null }), true);
});

test('validates versioned Kafka messages with payloads that omit ticketId', () => {
  assert.deepEqual(contracts.kafkaTopics, {
    messageCreated: 'support.message.created.v1',
    draftReady: 'ai.draft.ready.v1',
  });
  const messageEvent = {
    eventId: fixtures.message.id,
    ticketId: fixtures.message.ticketId,
    version: 1,
    occurredAt: fixtures.message.createdAt,
    payload: {
      id: fixtures.message.id,
      authorId: fixtures.message.authorId,
      authorRole: fixtures.message.authorRole,
      text: fixtures.message.text,
      createdAt: fixtures.message.createdAt,
    },
  };
  assert.equal(valid(contracts.kafkaMessageCreatedSchema, messageEvent), true);
  for (const authorRole of ['bot', 'system']) {
    assert.equal(contracts.kafkaMessageCreatedSchema.safeParse({
      ...messageEvent,
      payload: { ...messageEvent.payload, authorRole },
    }).success, false);
    assert.equal(contracts.messageSchema.safeParse({ ...fixtures.message, authorRole }).success, true);
  }
  assert.equal(
    valid(contracts.kafkaMessageCreatedSchema, { ...messageEvent, version: 2 }),
    false,
  );
  assert.equal(
    valid(contracts.kafkaMessageCreatedSchema, {
      ...messageEvent,
      payload: fixtures.message,
    }),
    false,
  );

  const draftEvent = {
    eventId: fixtures.draft.id,
    ticketId: fixtures.draft.ticketId,
    version: 1,
    occurredAt: fixtures.draft.createdAt,
    payload: {
      id: fixtures.draft.id,
      sourceMessageId: fixtures.draft.sourceMessageId,
      text: fixtures.draft.text,
      createdAt: fixtures.draft.createdAt,
    },
  };
  assert.equal(valid(contracts.kafkaDraftReadySchema, draftEvent), true);
  assert.equal(
    valid(contracts.kafkaDraftReadySchema, { ...draftEvent, version: 0 }),
    false,
  );
  assert.equal(
    valid(contracts.kafkaDraftReadySchema, {
      ...draftEvent,
      payload: fixtures.draft,
    }),
    false,
  );
});

test('validates socket event names, subscriptions, acknowledgements, and full payloads', () => {
  assert.deepEqual(contracts.socketEvents, {
    subscribe: 'ticket.subscribe',
    ticketStatusChanged: 'ticket.status_changed',
    ticketQueueChanged: 'ticket.queue_changed',
    messageCreated: 'message.created',
    draftUpdated: 'draft.updated',
  });
  assert.equal(
    valid(contracts.ticketSubscriptionSchema, {
      ticketId: fixtures.ticketSummary.id,
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketSubscriptionAckSchema, {
      ok: true,
      ticketId: fixtures.ticketSummary.id,
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketSubscriptionAckSchema, {
      ok: false,
      error: fixtures.apiError,
    }),
    true,
  );
  assert.equal(
    valid(contracts.ticketSubscriptionAckSchema, { ok: true, ticketId: 'bad' }),
    false,
  );
  assert.equal(
    valid(contracts.socketMessageCreatedSchema, fixtures.message),
    true,
  );
  assert.equal(valid(contracts.socketDraftUpdatedSchema, fixtures.draft), true);
});

test('validates bot actions and keeps autonomous decisions separate from customer confirmation', () => {
  const { botActionRequestSchema, botCompleteRequestSchema } = contracts;
  const messageId = fixtures.message.id;
  const work = { ticketId: fixtures.ticketSummary.id, leaseId: messageId };
  assert.equal(valid(botActionRequestSchema, { action: 'confirm', messageId }), true);
  assert.equal(valid(botActionRequestSchema, { action: 'confirm' }), false);
  assert.equal(valid(botActionRequestSchema, { action: 'handoff' }), true);
  assert.equal(valid(botActionRequestSchema, { action: 'handoff', messageId }), true);
  assert.equal(valid(botCompleteRequestSchema, { ...work, decision: { action: 'confirm' } }), false);
  assert.equal(valid(botCompleteRequestSchema, { ...work, decision: { action: 'solution', text: 'Try again' } }), true);
  assert.equal(
    valid(contracts.socketMessageCreatedSchema, { ...fixtures.message, authorRole: 'bot', botSolution: true }),
    true,
  );
  assert.equal(valid(contracts.userSchema, { ...fixtures.user, role: 'bot' }), false);
});
