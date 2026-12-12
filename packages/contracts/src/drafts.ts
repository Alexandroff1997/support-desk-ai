import { z } from 'zod';
import {
  uuidSchema,
  utcDateTimeSchema,
  messageTextSchema,
  positiveIntSchema,
} from './primitives';

export const draftCitationSchema = z.strictObject({
  sourceId: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  excerpt: z.string().trim().min(1).max(480).optional(),
});
export type DraftCitation = z.infer<typeof draftCitationSchema>;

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
