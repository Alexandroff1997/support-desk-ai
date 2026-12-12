import { z } from 'zod';
import { uuidSchema, positiveIntSchema } from './primitives';
import { messageSchema } from './messages';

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
