import { z } from 'zod';
import {
  uuidSchema,
  utcDateTimeSchema,
  positiveIntSchema,
  limitInputSchema,
} from './primitives';

export const ticketSubjectMaxLength = 160;
export const ticketDescriptionMaxLength = 4000;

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
