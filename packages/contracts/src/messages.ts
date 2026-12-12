import { z } from 'zod';
import {
  uuidSchema,
  utcDateTimeSchema,
  messageMaxLength,
  messageTextSchema,
  positiveIntSchema,
  limitInputSchema,
} from './primitives';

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
