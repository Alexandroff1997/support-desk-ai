import {
  categoryListResponseSchema,
  messageHistoryResponseSchema,
  messageSchema,
  orderListResponseSchema,
  ticketListResponseSchema,
  ticketSchema,
  type CreateMessageRequest,
  type CreateTicketRequest,
  type BotActionRequest,
  type TicketResolutionRequest,
  type TicketListQuery,
} from '@support-desk/contracts';
import { browserClient } from '../../../shared/api/browser-client';
import { ticketPath } from './endpoints';

export type TicketScope = 'mine' | 'queue';

export function listTickets(scope: TicketScope, cursor: string | null, signal?: AbortSignal, status?: TicketListQuery['status']) {
  const query = new URLSearchParams({ limit: '20' });
  if (status) query.set('status', status);
  if (cursor) query.set('cursor', cursor);
  return browserClient(`/api/tickets/${scope}?${query}`, ticketListResponseSchema, { signal });
}

export function listCategories(signal?: AbortSignal) {
  return browserClient('/api/categories', categoryListResponseSchema, { signal });
}

export function listOrders(signal?: AbortSignal) {
  return browserClient('/api/orders', orderListResponseSchema, { signal });
}

export function createTicket(input: CreateTicketRequest) {
  return browserClient('/api/tickets', ticketSchema, { method: 'POST', body: input });
}

export function getTicket(id: string, signal?: AbortSignal) {
  return browserClient(ticketPath(id), ticketSchema, { signal });
}

export function getTicketMessages(id: string, cursor: { beforeSeq: number } | { afterSeq: number } | null, signal: AbortSignal) {
  const query = new URLSearchParams({ limit: '30' });
  if (cursor && 'beforeSeq' in cursor) query.set('beforeSeq', String(cursor.beforeSeq));
  else if (cursor) query.set('afterSeq', String(cursor.afterSeq));
  return browserClient(`${ticketPath(id)}/messages?${query}`, messageHistoryResponseSchema, { signal });
}

export function claimTicket(id: string) {
  return browserClient(`${ticketPath(id)}/claim`, ticketSchema, { method: 'POST' });
}

export function updateTicketResolution(id: string, action: TicketResolutionRequest['action']) {
  return browserClient(`${ticketPath(id)}/resolution`, ticketSchema, { method: 'POST', body: { action } });
}

export function sendBotAction(id: string, input: BotActionRequest) {
  return browserClient(`${ticketPath(id)}/bot-action`, ticketSchema, { method: 'POST', body: input });
}

export function closeTicket(id: string) {
  return browserClient(`${ticketPath(id)}/close`, ticketSchema, { method: 'POST' });
}

export function sendTicketMessage(id: string, input: CreateMessageRequest) {
  return browserClient(`${ticketPath(id)}/messages`, messageSchema, { method: 'POST', body: input });
}
