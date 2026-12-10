import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query';
import { listTickets, type TicketScope } from '../api/tickets';
import { ticketKeys } from './ticket-keys';

export function ticketListQueryOptions(scope: TicketScope) {
  return infiniteQueryOptions({
    queryKey: ticketKeys.list(scope),
    queryFn: ({ pageParam, signal }) => listTickets(scope, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    refetchInterval: scope === 'queue' ? 10_000 : false,
  });
}

export function useTicketList(scope: TicketScope) {
  return useInfiniteQuery(ticketListQueryOptions(scope));
}
