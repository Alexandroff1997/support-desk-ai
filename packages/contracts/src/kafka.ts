import { z } from 'zod';
import { uuidSchema, utcDateTimeSchema, userRoleSchema } from './primitives';
import { messageSchema } from './messages';
import { draftSchema } from './drafts';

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
