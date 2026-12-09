'use client';

import type { MessageHistoryResponse, Ticket, User } from '@support-desk/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { claimTicket, closeTicket, getTicket, sendTicketMessage } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { useTicketHistory } from '../../features/chat/model/use-ticket-history';
import { SignOutButton } from '../../features/sign-out/ui/sign-out-button';
import type { Theme } from '../../features/theme/model/theme-cookie';
import { ApiError } from '../../shared/api/api-error';
import { Button } from '../../shared/ui/button';
import { TicketList } from '../ticket-list/ticket-list';
import { TicketWorkspace } from './ticket-workspace';

type Props = {
  initialTicket: Ticket;
  initialHistory: MessageHistoryResponse;
  user: User;
  theme: Theme;
};

export function LiveTicketWorkspace({ initialTicket, initialHistory, user, theme }: Props) {
  const id = initialTicket.id;
  const queryClient = useQueryClient();
  const detailKey = ticketKeys.detail(id);
  const { data: ticket } = useQuery({
    queryKey: detailKey,
    queryFn: ({ signal }) => getTicket(id, signal),
    initialData: initialTicket,
    refetchInterval: 15_000,
  });
  const history = useTicketHistory(id, initialHistory);
  const recent = useTicketList('mine');
  const recentTickets = recent.data?.pages[0]?.items ?? [];
  const operator = user.role === 'agent';
  const assignedHere = ticket.assigneeId === user.id;

  const update = useMutation({
    mutationFn: (action: 'claim' | 'close') => action === 'claim' ? claimTicket(id) : closeTicket(id),
    async onSuccess(result) {
      await queryClient.cancelQueries({ queryKey: detailKey });
      queryClient.setQueryData(detailKey, result);
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
    },
    onError(error) {
      if (error instanceof ApiError && [403, 409].includes(error.status)) {
        void queryClient.invalidateQueries({ queryKey: detailKey });
        void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
      }
    },
  });

  async function send(text: string, clientMessageId: string) {
    try {
      history.confirm(await sendTicketMessage(id, { text, clientMessageId }));
    } catch (error) {
      if (error instanceof ApiError && [403, 409].includes(error.status)) {
        await queryClient.invalidateQueries({ queryKey: detailKey });
      }
      throw error;
    }
  }

  const readOnlyReason = ticket.status === 'closed' ? 'Заявка закрыта.'
    : operator && !assignedHere ? 'Сообщения может отправлять назначенный оператор.' : undefined;
  const actions = operator ? (
    <>
      {ticket.status === 'open' && ticket.assigneeId === null && (
        <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate('claim')}>Взять в работу</Button>
      )}
      {ticket.status !== 'closed' && assignedHere && (
        <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate('close')}>Закрыть заявку</Button>
      )}
      {update.isError && (
        <p role="alert" className="text-sm text-error">
          {update.variables === 'claim' && update.error instanceof ApiError && update.error.status === 409
            ? 'Заявку уже взял другой оператор.' : 'Не удалось изменить заявку. Попробуйте ещё раз.'}
        </p>
      )}
    </>
  ) : undefined;

  return (
    <TicketWorkspace
      ticket={ticket}
      theme={theme}
      messages={history.messages}
      earlierMessages={history.hasOlder && (
        <div className="grid justify-items-center gap-2 py-3">
          <Button variant="secondary" disabled={history.olderStatus === 'loading'} onClick={() => void history.loadOlder()}>
            {history.olderStatus === 'loading' ? 'Загружаем…' : 'Загрузить ранние сообщения'}
          </Button>
          {history.olderStatus === 'error' && <p role="alert" className="app-panel px-4 py-2 text-sm text-error">Не удалось загрузить ранние сообщения.</p>}
        </div>
      )}
      orderDetails={[]}
      managed
      actions={actions}
      composer={{ onSend: send, readOnlyReason }}
      sessionAction={<SignOutButton />}
      newTicketHref={operator ? undefined : '/tickets/new'}
      ticketList={<TicketList tickets={recentTickets} activeTicketId={id} ticketHref={(item) => `/tickets/${item.id}`} />}
      listLink={operator
        ? { href: assignedHere ? '/desk?scope=mine' : '/desk', label: assignedHere ? 'Назначенные мне' : 'Очередь' }
        : { href: '/tickets', label: 'Мои заявки' }}
    />
  );
}
