import type { TicketScope } from '../api/tickets';

export const ticketKeys = {
  list: (scope: TicketScope) => ['tickets', 'list', scope] as const,
  detail: (id: string) => ['tickets', 'detail', id] as const,
  history: (id: string) => ['tickets', 'history', id] as const,
  categories: ['tickets', 'categories'] as const,
};
