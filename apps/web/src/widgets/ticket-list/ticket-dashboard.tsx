'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { socketEvents } from '@support-desk/contracts';
import { useSessionSocket } from '../../entities/session/model/socket-provider';
import { claimTicket, getTicket, type TicketScope } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { ApiError, isUncertainMutation } from '../../shared/api/api-error';
import { Button } from '../../shared/ui/button';
import { EmptyState } from '../../shared/ui/empty-state';
import { Icon } from '../../shared/ui/icon';
import { TicketList } from '../../entities/ticket/ui/ticket-list';

export function TicketDashboard({ scope, operatorId }: { scope: TicketScope; operatorId?: string }) {
  const query = useTicketList(scope);
  const queryClient = useQueryClient();
  const socket = useSessionSocket();
  const router = useRouter();
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  useEffect(() => {
    if (scope !== 'queue' || !operatorId) return;
    const refreshQueue = () => {
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
    };
    const goOnline = () => { socket.connect(); };
    socket.on(socketEvents.ticketQueueChanged, refreshQueue);
    socket.on('connect', refreshQueue);
    window.addEventListener('online', goOnline);
    if (navigator.onLine) socket.connect();
    return () => {
      socket.off(socketEvents.ticketQueueChanged, refreshQueue);
      socket.off('connect', refreshQueue);
      window.removeEventListener('online', goOnline);
      socket.disconnect();
    };
  }, [operatorId, queryClient, scope, socket]);
  const claim = useMutation({
    mutationFn: claimTicket,
    onSuccess(ticket) {
      setClaimMessage(null);
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
      router.push(`/tickets/${ticket.id}`);
    },
    async onError(error, ticketId) {
      if (error instanceof ApiError && error.status === 409) {
        setClaimMessage('Заявку уже взял другой оператор.');
        void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
      } else if (isUncertainMutation(error)) {
        setClaimMessage('Проверяем, удалось ли взять заявку в работу…');
        try {
          const ticket = await queryClient.fetchQuery({
            queryKey: ticketKeys.detail(ticketId),
            queryFn: ({ signal }) => getTicket(ticketId, signal),
          });
          if (ticket.assigneeId === operatorId) {
            setClaimMessage(null);
            router.push(`/tickets/${ticket.id}`);
          } else {
            setClaimMessage(ticket.assigneeId
              ? 'Заявку уже взял другой оператор.'
              : 'Назначение не подтверждено. Если заявка ещё в очереди, повторите действие.');
          }
        } catch {
          setClaimMessage('Не удалось сверить назначение. Обновите списки и проверьте «Назначенные мне».');
        } finally {
          // A successful claim can remove the cursor of an already loaded queue page.
          void queryClient.resetQueries({ queryKey: ticketKeys.list('queue') });
          void queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
        }
      } else {
        setClaimMessage('Не удалось взять заявку в работу. Попробуйте ещё раз.');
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
      {operatorId ? (
        <nav aria-label="Разделы заявок" className="flex flex-wrap gap-2">
          <Link href="/desk" aria-current={scope === 'queue' ? 'page' : undefined} className="app-action bg-panel hover:bg-selection aria-[current=page]:bg-selection">Очередь</Link>
          <Link href="/desk?scope=mine" aria-current={scope === 'mine' ? 'page' : undefined} className="app-action bg-panel hover:bg-selection aria-[current=page]:bg-selection">Назначенные мне</Link>
        </nav>
      ) : (
        <Link href="/tickets/new" className="app-action w-fit gap-2 bg-action text-on-action hover:bg-action-hover">
          <Icon name="compose" className="size-5" /> Новая заявка
        </Link>
      )}

      {claimMessage && (
        <p role="alert" className="app-panel px-4 py-3 text-error">
          {claimMessage}
        </p>
      )}
      {query.isPending && <div role="status"><EmptyState title="Загружаем заявки…" /></div>}
      {query.isError && (
        <EmptyState
          title={cursorExpired ? 'Список заявок изменился' : 'Не удалось загрузить заявки'}
          action={<Button onClick={refresh} disabled={query.isFetching}>Повторить</Button>}
        />
      )}
      {scope === 'queue' && query.isSuccess && (
        <Button variant="secondary" className="w-fit" onClick={refresh} disabled={query.isFetching}>
          {query.isFetching ? 'Обновляем очередь…' : 'Обновить очередь'}
        </Button>
      )}
      {query.isSuccess && tickets.length === 0 && (
        <EmptyState title={scope === 'queue' ? 'Очередь пуста' : operatorId ? 'Назначенных заявок пока нет' : 'У вас пока нет заявок'} />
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
