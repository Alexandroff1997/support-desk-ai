'use client';

import type { MessageHistoryResponse, Ticket, User } from '@support-desk/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { claimTicket, closeTicket, getTicket, listCategories, sendTicketMessage } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { useTicketDraft } from '../../entities/ticket/model/use-ticket-draft';
import { messageKey, type OutgoingMessage } from '../../features/chat/model/message-history';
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
  const history = useTicketHistory(id, initialHistory, user);
  const inFlight = useRef(new Set<string>());
  const [lastAttempt, setLastAttempt] = useState<string>();
  const [lastAccepted, setLastAccepted] = useState<string>();
  const recent = useTicketList('mine');
  const recentTickets = recent.data?.pages[0]?.items ?? [];
  const operator = user.role === 'agent';
  const assignedHere = ticket.assigneeId === user.id;
  const readOnlyReason = ticket.status === 'closed' ? 'Заявка закрыта.'
    : operator && !assignedHere ? 'Сообщения может отправлять назначенный оператор.' : undefined;
  const lastMessage = history.latestMessage;
  const draft = useTicketDraft(id, operator && !readOnlyReason && lastMessage?.authorRole === 'customer'
    ? lastMessage
    : undefined);
  const categories = useQuery({
    queryKey: ticketKeys.categories,
    queryFn: ({ signal }) => listCategories(signal),
    enabled: Boolean(draft.draft && ticket.categoryId),
  });
  const category = categories.data?.items.find(({ id }) => id === ticket.categoryId)?.name;
  const failedMessage = history.outgoingMessages.findLast(({ delivery }) => delivery === 'failed');
  const lastOutgoing = history.outgoingMessages.find(({ clientMessageId }) => clientMessageId === lastAttempt);
  const lastAttemptConfirmed = lastAttempt !== undefined && (
    lastAccepted === lastAttempt || lastOutgoing?.delivery === 'confirmed' ||
    history.messages.some(({ authorId, clientMessageId }) => authorId === user.id && clientMessageId === lastAttempt)
  );
  const deliveryNotice = failedMessage ? failedMessage.storageUnavailable
    ? 'Неотправленное сообщение доступно до обновления. Скопируйте его, чтобы сохранить текст.'
    : 'Есть неотправленное сообщение.'
    : lastOutgoing?.delivery === 'pending' ? 'Отправляем сообщение…'
      : lastAttemptConfirmed ? 'Сообщение отправлено.' : undefined;

  useEffect(() => {
    if (!lastAttempt || !lastAttemptConfirmed || failedMessage || lastOutgoing?.delivery === 'pending') return;
    const timeout = window.setTimeout(() => {
      setLastAttempt((current) => current === lastAttempt ? undefined : current);
    }, 3000);
    return () => window.clearTimeout(timeout);
  }, [lastAttempt, lastAttemptConfirmed, failedMessage, lastOutgoing?.delivery]);

  const update = useMutation({
    mutationFn: (action: 'claim' | 'close') => action === 'claim' ? claimTicket(id) : closeTicket(id),
    async onSuccess(result) {
      await queryClient.cancelQueries({ queryKey: detailKey });
      queryClient.setQueryData(detailKey, result);
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') });
      void queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') });
    },
    async onError() {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: detailKey }),
        queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') }),
        queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') }),
      ]);
    },
  });

  async function transmit({ text, clientMessageId }: OutgoingMessage): Promise<'blocked' | void> {
    inFlight.current.add(clientMessageId);
    try {
      const message = await sendTicketMessage(id, { text, clientMessageId });
      history.receiveMessages([message]);
      setLastAccepted(clientMessageId);
    } catch (error) {
      const blocked = error instanceof ApiError && [403, 409].includes(error.status);
      if (blocked) await queryClient.invalidateQueries({ queryKey: detailKey });
      history.dispatch({ type: 'sendFailed', clientMessageId });
      if (blocked) return 'blocked';
    } finally {
      inFlight.current.delete(clientMessageId);
    }
  }

  async function send(text: string): Promise<'blocked' | 'blocked-volatile' | void> {
    if (readOnlyReason) return 'blocked-volatile';
    const message: OutgoingMessage = {
      authorId: user.id,
      authorRole: user.role,
      clientMessageId: crypto.randomUUID(),
      text,
      createdAt: new Date().toISOString(),
      delivery: 'pending',
    };
    const stored = history.rememberOutgoing(message);
    setLastAttempt(message.clientMessageId);
    history.dispatch({ type: 'sendStarted', message: stored ? message : { ...message, storageUnavailable: true } });
    const result = await transmit(message);
    return result === 'blocked' && !stored ? 'blocked-volatile' : result;
  }

  function retry(message: OutgoingMessage) {
    if (readOnlyReason || inFlight.current.has(message.clientMessageId)) return;
    setLastAttempt(message.clientMessageId);
    history.dispatch({ type: 'sendRetried', clientMessageId: message.clientMessageId });
    void transmit(message);
  }

  function showFailedMessage() {
    if (!failedMessage) return;
    const element = document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageKey(failedMessage))}"]`);
    element?.scrollIntoView({ block: 'nearest' });
    element?.focus({ preventScroll: true });
  }

  const changeFailed = update.isError && (
    update.variables === 'claim' ? !assignedHere : ticket.status !== 'closed'
  );
  const actions = operator ? (
    <>
      {ticket.status === 'open' && ticket.assigneeId === null && (
        <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate('claim')}>Взять в работу</Button>
      )}
      {ticket.status !== 'closed' && assignedHere && (
        <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate('close')}>Закрыть заявку</Button>
      )}
      {changeFailed && (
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
      currentUserId={user.id}
      theme={theme}
      messages={history.messages}
      outgoingMessages={history.outgoingMessages}
      onRetry={readOnlyReason ? undefined : retry}
      earlierMessages={history.hasOlder && (
        <div className="grid justify-items-center gap-2 py-3">
          <Button variant="secondary" disabled={history.olderStatus === 'loading'} onClick={() => void history.loadOlder()}>
            {history.olderStatus === 'loading' ? 'Загружаем…' : 'Загрузить ранние сообщения'}
          </Button>
          {history.olderStatus === 'error' && <p role="alert" className="app-panel px-4 py-2 text-sm text-error">Не удалось загрузить ранние сообщения.</p>}
        </div>
      )}
      actions={actions}
      composer={{
        ...draft,
        draft: draft.draft && { ...draft.draft, category },
        onSend: send,
        readOnlyReason,
        deliveryNotice,
        deliveryNoticeKey: lastAttempt,
        onShowFailed: failedMessage ? showFailedMessage : undefined,
      }}
      sessionAction={<SignOutButton />}
      newTicketHref={operator ? undefined : '/tickets/new'}
      ticketList={<TicketList tickets={recentTickets} activeTicketId={id} ticketHref={(item) => `/tickets/${item.id}`} />}
      listLink={operator
        ? { href: assignedHere ? '/desk?scope=mine' : '/desk', label: assignedHere ? 'Назначенные мне' : 'Очередь' }
        : { href: '/tickets', label: 'Мои заявки' }}
    />
  );
}
