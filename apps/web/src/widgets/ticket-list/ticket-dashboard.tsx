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
import { TicketPreview } from './ticket-preview';
import './ticket-dashboard.css';

type StatusFilter = 'all' | 'open' | 'in_progress' | 'resolved' | 'closed';
const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'open', label: 'Открытые' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'resolved', label: 'Ответ дан' },
  { value: 'closed', label: 'Закрытые' },
];

export function TicketDashboard({ scope, operatorId }: { scope: TicketScope; operatorId?: string }) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const query = useTicketList(scope, statusFilter === 'all' ? undefined : statusFilter);
  const queryClient = useQueryClient();
  const socket = useSessionSocket();
  const router = useRouter();
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [search, setSearch] = useState('');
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
  const needle = search.trim().toLocaleLowerCase('ru');
  const visibleTickets = tickets.filter(ticket =>
    `${ticket.subject} ${ticket.orderNumber ?? ''}`.toLocaleLowerCase('ru').includes(needle));
  const cursorExpired = query.error instanceof ApiError && query.error.code === 'INVALID_CURSOR';

  function refresh() {
    if (cursorExpired) void queryClient.resetQueries({ queryKey: ticketKeys.list(scope) });
    else void query.refetch();
  }

  const first = visibleTickets.at(0);
  function claimButton(id: string) {
    const label = claim.isPending && claim.variables === id ? 'Назначаем…' : 'Взять в работу';
    return (
      <Button title={label} disabled={claim.isPending} onClick={() => claim.mutate(id)}>
        <Icon name="headset" className="size-5" /><span>{label}</span>
      </Button>
    );
  }

  const list = (
    <section aria-label={scope === 'queue' ? 'Очередь заявок' : 'Список заявок'} className="ticket-dashboard">
      {operatorId ? (
        <>
          <div className="desk-title">
            <h1>{scope === 'queue' ? 'Очередь' : 'Назначенные мне'}</h1>
            <Button variant="secondary" onClick={refresh} disabled={query.isFetching}
              aria-label={scope === 'queue' ? 'Обновить очередь' : 'Обновить список'}>
              <Icon name="refresh" className="size-5" />
            </Button>
          </div>
          <nav aria-label="Разделы заявок" className="desk-tabs">
            <Link href="/desk?scope=mine" aria-current={scope === 'mine' ? 'page' : undefined}>Назначенные мне</Link>
            <Link href="/desk" aria-current={scope === 'queue' ? 'page' : undefined}>Очередь</Link>
          </nav>
        </>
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
      <div className="ticket-dashboard__tools">
        <label className="dashboard-search">
          <Icon name="search" />
          <input type="search" name="ticket" autoComplete="off" placeholder="Найти заявку"
            aria-label="Поиск по загруженным заявкам" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {scope !== 'queue' && <div className="ticket-dashboard__filters" role="group" aria-label="Фильтр по статусу">
          {statusFilters.filter(filter => !operatorId || filter.value !== 'open').map((filter) => (
            <button key={filter.value} type="button" aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}>{filter.label}</button>
          ))}
        </div>}
        {query.hasNextPage && needle && <p className="w-full text-sm text-muted">Поиск по тексту выполняется среди загруженных заявок.</p>}
      </div>
      {query.isPending && <div role="status" className="ticket-skeleton">Загружаем заявки…</div>}
      {query.isError && (
        <EmptyState
          title={cursorExpired ? 'Список заявок изменился' : 'Не удалось загрузить заявки'}
          action={<Button onClick={refresh} disabled={query.isFetching}>Повторить</Button>}
        />
      )}
      {query.isSuccess && tickets.length === 0 && (
        <EmptyState title={statusFilter !== 'all' ? 'Нет заявок с таким статусом' : scope === 'queue' ? 'Очередь пуста' : operatorId ? 'Назначенных заявок пока нет' : 'У вас пока нет заявок'} />
      )}
      {query.isSuccess && tickets.length > 0 && visibleTickets.length === 0 && (
        <div role="status"><EmptyState title="Ничего не найдено" /></div>
      )}
      {visibleTickets.length > 0 && (
        <TicketList
          tickets={visibleTickets}
          showTable
          ticketHref={(ticket) => `/tickets/${ticket.id}`}
          renderAction={scope === 'queue' ? (ticket) => claimButton(ticket.id) : undefined}
        />
      )}
      {query.hasNextPage && !query.isError && (
        <Button variant="secondary" className="justify-self-center" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
        </Button>
      )}
    </section>
  );

  if (!operatorId) return list;
  return (
    <div className="operator-desk">
      {list}
      {first && <TicketPreview key={first.id} ticket={first} operatorId={operatorId}
        claim={scope === 'queue' ? claimButton(first.id) : undefined} />}
    </div>
  );
}
