import type { TicketScope } from '../api/tickets';

export const ticketKeys = {
  list: (scope: TicketScope) => ['tickets', 'list', scope] as const,
  detail: (id: string) => ['tickets', 'detail', id] as const,
  categories: ['tickets', 'categories'] as const,
  orders: (userId: string) => ['tickets', 'orders', userId] as const,
};
