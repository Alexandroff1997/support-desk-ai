import {
  categoryListResponseSchema,
  messageHistoryResponseSchema,
  messageSchema,
  ticketListResponseSchema,
  ticketSchema,
  type CreateMessageRequest,
  type CreateTicketRequest,
} from '@support-desk/contracts';
import { browserClient } from '../../../shared/api/browser-client';

export type TicketScope = 'mine' | 'queue';

export const ticketPath = (id: string) => `/api/tickets/${encodeURIComponent(id)}` as const;
export const ticketMessagesPath = (id: string) => `${ticketPath(id)}/messages?limit=30` as const;

export function listTickets(scope: TicketScope, cursor: string | null, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: '20' });
  if (cursor) query.set('cursor', cursor);
  return browserClient(`/api/tickets/${scope}?${query}`, ticketListResponseSchema, { signal });
}

export function listCategories(signal?: AbortSignal) {
  return browserClient('/api/categories', categoryListResponseSchema, { signal });
}

export function createTicket(input: CreateTicketRequest) {
  return browserClient('/api/tickets', ticketSchema, { method: 'POST', body: input });
}

export function getTicket(id: string, signal?: AbortSignal) {
  return browserClient(ticketPath(id), ticketSchema, { signal });
}

export function getTicketMessages(id: string, signal?: AbortSignal) {
  return browserClient(ticketMessagesPath(id), messageHistoryResponseSchema, { signal });
}

export function claimTicket(id: string) {
  return browserClient(`${ticketPath(id)}/claim`, ticketSchema, { method: 'POST' });
}

export function closeTicket(id: string) {
  return browserClient(`${ticketPath(id)}/close`, ticketSchema, { method: 'POST' });
}

export function sendTicketMessage(id: string, input: CreateMessageRequest) {
  return browserClient(`${ticketPath(id)}/messages`, messageSchema, { method: 'POST', body: input });
}
