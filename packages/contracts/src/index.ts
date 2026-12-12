import { z } from 'zod';

export const sessionCookieName = 'sid' as const;

export const apiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'INVALID_CURSOR',
  'INVALID_CREDENTIALS',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
  'HTTP_ERROR',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z
  .object({
    code: apiErrorCodeSchema,
    message: z.string().min(1),
  })
  .strict();
export type ApiError = z.infer<typeof apiErrorSchema>;

const uuidSchema = z.uuid();
const utcDateTimeSchema = z.iso.datetime();
const emailSchema = z.email().max(254);
const userRoleSchema = z.enum(['customer', 'agent']);
export const ticketSubjectMaxLength = 160;
export const ticketDescriptionMaxLength = 4000;
const messageMaxLength = 4000;
const messageTextSchema = z.string().min(1).max(messageMaxLength);
const positiveIntSchema = z.int().min(1).max(2_147_483_647);

export const loginRequestSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const userSchema = z
  .object({
    id: uuidSchema,
    email: emailSchema,
    role: userRoleSchema,
    displayName: z.string().min(1).max(120).nullable(),
  })
  .strict();
export type User = z.infer<typeof userSchema>;

export const meResponseSchema = z.object({ user: userSchema }).strict();
export type MeResponse = z.infer<typeof meResponseSchema>;

export const loginResponseSchema = meResponseSchema;
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const ticketStatusSchema = z.enum([
  'open',
  'in_progress',
  'resolved',
  'closed',
]);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

export const botStateSchema = z.enum([
  'answering',
  'waiting_customer',
  'awaiting_confirmation',
  'waiting_agent',
  'closed',
]);
export type BotState = z.infer<typeof botStateSchema>;

export const botHandoffReasonSchema = z.enum([
  'requested',
  'insufficient_evidence',
  'needs_agent',
  'clarification_limit',
  'solution_limit',
  'reply_limit',
  'provider_error',
  'disabled',
]);
export type BotHandoffReason = z.infer<typeof botHandoffReasonSchema>;

export const botActionRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('handoff'), messageId: uuidSchema.optional() }),
  z.strictObject({
    action: z.enum(['confirm', 'continue']),
    messageId: uuidSchema,
  }),
]);
export type BotActionRequest = z.infer<typeof botActionRequestSchema>;

export const ticketResolutionRequestSchema = z
  .object({ action: z.enum(['answer', 'confirm', 'continue']) })
  .strict();
export type TicketResolutionRequest = z.infer<typeof ticketResolutionRequestSchema>;

export const ticketSummarySchema = z
  .object({
    id: uuidSchema,
    customerId: uuidSchema,
    assigneeId: uuidSchema.nullable(),
    categoryId: uuidSchema.nullable(),
    orderNumber: positiveIntSchema.nullable(),
    subject: z.string().min(1).max(ticketSubjectMaxLength),
    status: ticketStatusSchema,
    botState: botStateSchema.optional(),
    createdAt: utcDateTimeSchema,
    updatedAt: utcDateTimeSchema,
  })
  .strict();
export type TicketSummary = z.infer<typeof ticketSummarySchema>;

export const ticketSchema = ticketSummarySchema.extend({
  description: z.string().min(1).max(ticketDescriptionMaxLength),
  botConfirmationMessageId: uuidSchema.optional(),
  handoff: z.strictObject({
    reason: botHandoffReasonSchema,
    summary: z.string().min(1).max(12_000),
  }).optional(),
});
export type Ticket = z.infer<typeof ticketSchema>;

export const createTicketRequestSchema = z
  .object({
    clientRequestId: uuidSchema.optional(),
    subject: z.string().trim().min(1).max(ticketSubjectMaxLength),
    description: z.string().trim().min(1).max(ticketDescriptionMaxLength),
    categoryId: uuidSchema.nullish(),
    orderNumber: positiveIntSchema.nullish(),
  })
  .strict();
export type CreateTicketRequest = z.infer<typeof createTicketRequestSchema>;

const limitInputSchema = z
  .union([
    z.number().int().min(1).max(100),
    z
      .string()
      .regex(/^(?:[1-9]\d?|100)$/)
      .transform(Number),
  ])
  .default(20);

export const ticketListQuerySchema = z
  .object({
    status: ticketStatusSchema.optional(),
    cursor: uuidSchema.optional(),
    limit: limitInputSchema,
  })
  .strict();
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;

export const ticketListResponseSchema = z
  .object({
    items: z.array(ticketSummarySchema).max(100),
    nextCursor: uuidSchema.nullable(),
  })
  .strict();
export type TicketListResponse = z.infer<typeof ticketListResponseSchema>;

export const ticketParamsSchema = z.object({ ticketId: uuidSchema }).strict();
export type TicketParams = z.infer<typeof ticketParamsSchema>;

const categorySchema = z.strictObject({
  id: uuidSchema,
  name: z.string().min(1),
});
export const categoryListResponseSchema = z.strictObject({
  items: z.array(categorySchema),
});
export type CategoryListResponse = z.infer<typeof categoryListResponseSchema>;

const orderSchema = z.strictObject({
  number: positiveIntSchema,
  createdAt: utcDateTimeSchema,
});
export const orderListResponseSchema = z.strictObject({
  items: z.array(orderSchema),
});
export type OrderListResponse = z.infer<typeof orderListResponseSchema>;

const messageAuthorRoleSchema = z.enum(['customer', 'agent', 'bot', 'system']);

export const messageSchema = z
  .object({
    id: uuidSchema,
    ticketId: uuidSchema,
    authorId: uuidSchema,
    authorRole: messageAuthorRoleSchema,
    clientMessageId: uuidSchema,
    seq: positiveIntSchema,
    text: messageTextSchema,
    botSolution: z.literal(true).optional(),
    createdAt: utcDateTimeSchema,
  })
  .strict();
export type Message = z.infer<typeof messageSchema>;

export const createMessageRequestSchema = z
  .object({
    clientMessageId: uuidSchema,
    text: z.string().trim().min(1).max(messageMaxLength),
  })
  .strict();
export type CreateMessageRequest = z.infer<typeof createMessageRequestSchema>;

const seqQuerySchema = z
  .union([
    z.int().min(0).max(2_147_483_647),
    z
      .string()
      .regex(/^(?:0|[1-9]\d{0,9})$/)
      .transform(Number),
  ])
  .pipe(z.int().min(0).max(2_147_483_647));

export const messageHistoryQuerySchema = z
  .object({
    beforeSeq: seqQuerySchema.refine((value) => value >= 1).optional(),
    afterSeq: seqQuerySchema.optional(),
    limit: limitInputSchema,
  })
  .strict()
  .refine(
    (query) => query.beforeSeq === undefined || query.afterSeq === undefined,
    {
      message: 'beforeSeq and afterSeq are mutually exclusive',
    },
  );
export type MessageHistoryQuery = z.infer<typeof messageHistoryQuerySchema>;

export const messageHistoryResponseSchema = z
  .object({
    items: z.array(messageSchema).max(100),
    previousSeq: positiveIntSchema.nullable(),
    nextSeq: positiveIntSchema.nullable(),
  })
  .strict();
export type MessageHistoryResponse = z.infer<
  typeof messageHistoryResponseSchema
>;

export const draftCitationSchema = z.strictObject({
  sourceId: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  excerpt: z.string().trim().min(1).max(480).optional(),
});
export type DraftCitation = z.infer<typeof draftCitationSchema>;

export const assistantTicketContextSchema = z.strictObject({
  ticketId: uuidSchema,
  subject: z.string().min(1).max(160),
  description: z.string().min(1).max(4000),
  orderNumber: positiveIntSchema.nullable(),
  triggerSeq: positiveIntSchema,
  messages: z.array(messageSchema).min(1).max(30),
});
export type AssistantTicketContext = z.infer<typeof assistantTicketContextSchema>;

const botDecisionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.enum(['solution', 'clarify']),
    text: z.string().trim().min(1).max(3800),
    summary: z.string().trim().min(1).max(1200).optional(),
  }),
  z.strictObject({
    action: z.literal('handoff'),
    reason: z.enum(['requested', 'insufficient_evidence', 'needs_agent', 'provider_error']),
    summary: z.string().trim().min(1).max(1200).optional(),
  }),
  z.strictObject({
    action: z.literal('continue'),
    summary: z.string().trim().min(1).max(1200).optional(),
  }),
]);
export type BotDecision = z.infer<typeof botDecisionSchema>;

export const botClaimResponseSchema = z.strictObject({
  job: z.strictObject({
    leaseId: uuidSchema,
    timeoutMs: positiveIntSchema,
    context: assistantTicketContextSchema,
    failedSolutions: z.int().min(0),
    awaitingConfirmation: z.boolean(),
  }).nullable(),
});
export type BotClaimResponse = z.infer<typeof botClaimResponseSchema>;

export const botCompleteRequestSchema = z.strictObject({
  ticketId: uuidSchema,
  leaseId: uuidSchema,
  decision: botDecisionSchema,
});
export type BotCompleteRequest = z.infer<typeof botCompleteRequestSchema>;

export const orderToolResultSchema = z.union([
  z.strictObject({
    orderNumber: positiveIntSchema,
    status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']),
  }),
  z.strictObject({ code: z.literal('ORDER_NOT_FOUND') }),
]);
export type OrderToolResult = z.infer<typeof orderToolResultSchema>;

export const draftSchema = z
  .object({
    id: uuidSchema,
    ticketId: uuidSchema,
    sourceMessageId: uuidSchema,
    text: messageTextSchema,
    createdAt: utcDateTimeSchema,
    citations: z.array(draftCitationSchema).max(3).optional(),
    triggerSeq: positiveIntSchema.optional(),
    needsHuman: z.boolean().optional(),
  })
  .strict();
export type Draft = z.infer<typeof draftSchema>;

export const draftResponseSchema = z
  .object({ draft: draftSchema.nullable() })
  .strict();
export type DraftResponse = z.infer<typeof draftResponseSchema>;

export const kafkaTopics = {
  messageCreated: 'support.message.created.v1',
  draftReady: 'ai.draft.ready.v1',
} as const;

const kafkaEnvelopeSchema = {
  eventId: uuidSchema,
  ticketId: uuidSchema,
  version: z.literal(1),
  occurredAt: utcDateTimeSchema,
};

export const kafkaMessageCreatedSchema = z
  .object({
    ...kafkaEnvelopeSchema,
    payload: messageSchema.omit({
      ticketId: true,
      clientMessageId: true,
      seq: true,
      botSolution: true,
    }).extend({ authorRole: userRoleSchema }),
  })
  .strict();
export type KafkaMessageCreated = z.infer<typeof kafkaMessageCreatedSchema>;

export const kafkaDraftReadySchema = z
  .object({
    ...kafkaEnvelopeSchema,
    payload: draftSchema.omit({ ticketId: true }),
  })
  .strict();
export type KafkaDraftReady = z.infer<typeof kafkaDraftReadySchema>;

export const socketEvents = {
  subscribe: 'ticket.subscribe',
  ticketStatusChanged: 'ticket.status_changed',
  ticketQueueChanged: 'ticket.queue_changed',
  messageCreated: 'message.created',
  draftUpdated: 'draft.updated',
} as const;

export const ticketSubscriptionSchema = z
  .object({ ticketId: uuidSchema })
  .strict();
export type TicketSubscription = z.infer<typeof ticketSubscriptionSchema>;

export const ticketSubscriptionAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), ticketId: uuidSchema }).strict(),
  z.object({ ok: z.literal(false), error: apiErrorSchema }).strict(),
]);
export type TicketSubscriptionAck = z.infer<typeof ticketSubscriptionAckSchema>;

export const socketTicketStatusChangedSchema = ticketSubscriptionSchema;
export type SocketTicketStatusChanged = z.infer<typeof socketTicketStatusChangedSchema>;

export const socketMessageCreatedSchema = messageSchema;
export type SocketMessageCreated = z.infer<typeof socketMessageCreatedSchema>;

export const socketDraftUpdatedSchema = draftSchema;
export type SocketDraftUpdated = z.infer<typeof socketDraftUpdatedSchema>;

export const agentPresenceSchema = z.strictObject({
  agentId: uuidSchema.nullable(),
  online: z.boolean().nullable(),
});
export type AgentPresence = z.infer<typeof agentPresenceSchema>;
