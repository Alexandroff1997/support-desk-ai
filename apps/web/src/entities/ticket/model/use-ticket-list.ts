import type { TicketListQuery } from '@support-desk/contracts';
import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query';
import { listTickets, type TicketScope } from '../api/tickets';
import { ticketKeys } from './ticket-keys';

export function ticketListQueryOptions(scope: TicketScope, status?: TicketListQuery['status']) {
  return infiniteQueryOptions({
    queryKey: status ? [...ticketKeys.list(scope), status] : ticketKeys.list(scope),
    queryFn: ({ pageParam, signal }) => listTickets(scope, pageParam, signal, status),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: scope === 'queue' ? 10_000 : false,
  });
}

export function useTicketList(scope: TicketScope, status?: TicketListQuery['status']) {
  return useInfiniteQuery(ticketListQueryOptions(scope, status));
}
