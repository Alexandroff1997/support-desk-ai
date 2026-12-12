import { z } from 'zod';
import { uuidSchema } from './primitives';
import { apiErrorSchema } from './errors';
import { messageSchema } from './messages';
import { draftSchema } from './drafts';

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
