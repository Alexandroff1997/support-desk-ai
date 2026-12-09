'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { claimTicket, type TicketScope } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { ApiError } from '../../shared/api/api-error';
import { Button } from '../../shared/ui/button';
import { EmptyState } from '../../shared/ui/empty-state';
import { Icon } from '../../shared/ui/icon';
import { TicketList } from './ticket-list';

export function TicketDashboard({ scope, operator = false }: { scope: TicketScope; operator?: boolean }) {
  const query = useTicketList(scope);
  const queryClient = useQueryClient();
  const router = useRouter();
  const claim = useMutation({
    mutationFn: claimTicket,
    onSuccess(ticket) {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
      router.push(`/tickets/${ticket.id}`);
    },
    onError(error) {
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
      }
    },
  });
  const tickets = query.data?.pages.flatMap((page) => page.items) ?? [];
  const cursorExpired = query.error instanceof ApiError && query.error.code === 'INVALID_CURSOR';

  function refresh() {
    if (cursorExpired) void queryClient.resetQueries({ queryKey: ticketKeys.list(scope) });
    else void query.refetch();
  }

  return (
    <section aria-label={scope === 'queue' ? 'Очередь заявок' : 'Список заявок'} className="grid gap-3">
      {operator ? (
        <nav aria-label="Разделы заявок" className="flex flex-wrap gap-2">
          <Link href="/desk" aria-current={scope === 'queue' ? 'page' : undefined} className="app-action bg-panel hover:bg-selection aria-[current=page]:bg-selection">Очередь</Link>
          <Link href="/desk?scope=mine" aria-current={scope === 'mine' ? 'page' : undefined} className="app-action bg-panel hover:bg-selection aria-[current=page]:bg-selection">Назначенные мне</Link>
        </nav>
      ) : (
        <Link href="/tickets/new" className="app-action w-fit gap-2 bg-action text-on-action hover:bg-action-hover">
          <Icon name="compose" className="size-5" /> Новая заявка
        </Link>
      )}

      {claim.isError && (
        <p role="alert" className="app-panel px-4 py-3 text-error">
          {claim.error instanceof ApiError && claim.error.status === 409
            ? 'Заявку уже взял другой оператор.'
            : 'Не удалось взять заявку в работу. Попробуйте ещё раз.'}
        </p>
      )}
      {query.isPending && <div role="status"><EmptyState title="Загружаем заявки…" /></div>}
      {query.isError && (
        <EmptyState
          title={cursorExpired ? 'Список заявок изменился' : 'Не удалось загрузить заявки'}
          action={<Button onClick={refresh} disabled={query.isFetching}>Повторить</Button>}
        />
      )}
      {query.isSuccess && tickets.length === 0 && (
        <EmptyState title={scope === 'queue' ? 'Очередь пуста' : operator ? 'Назначенных заявок пока нет' : 'У вас пока нет заявок'} />
      )}
      {tickets.length > 0 && (
        <TicketList
          tickets={tickets}
          showTable
          ticketHref={(ticket) => `/tickets/${ticket.id}`}
          renderAction={scope === 'queue' ? (ticket) => (
            <Button variant="secondary" disabled={claim.isPending} onClick={() => claim.mutate(ticket.id)}>
              {claim.isPending && claim.variables === ticket.id ? 'Назначаем…' : 'Взять в работу'}
            </Button>
          ) : undefined}
        />
      )}
      {query.hasNextPage && !query.isError && (
        <Button variant="secondary" className="justify-self-center" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
        </Button>
      )}
    </section>
  );
}
