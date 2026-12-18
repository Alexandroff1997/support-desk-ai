'use client';

import type { BotActionRequest, BotHandoffReason, MessageHistoryResponse, Ticket, TicketResolutionRequest, User } from '@support-desk/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { claimTicket, closeTicket, getTicket, listCategories, sendBotAction, sendTicketMessage, updateTicketResolution } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { useTicketList } from '../../entities/ticket/model/use-ticket-list';
import { useTicketDraft } from '../../features/chat/model/use-ticket-draft';
import { messageKey, type OutgoingMessage } from '../../features/chat/model/message-history';
import { useTicketHistory } from '../../features/chat/model/use-ticket-history';
import { ApiError } from '../../shared/api/api-error';
import { Button } from '../../shared/ui/button';
import { Dialog } from '../../shared/ui/dialog';
import { Icon } from '../../shared/ui/icon';
import { TicketList } from '../../entities/ticket/ui/ticket-list';
import { TicketWorkspace } from './ticket-workspace';
import { findCopilotTrigger } from '../../features/chat/model/copilot-trigger';

type Props = {
  initialTicket: Ticket;
  initialHistory: MessageHistoryResponse;
  user: User;
};

const handoffReasonLabels: Record<BotHandoffReason, string> = {
  requested: 'Клиент попросил оператора',
  insufficient_evidence: 'Недостаточно достоверной информации',
  needs_agent: 'Нужно участие специалиста',
  clarification_limit: 'Исчерпан лимит уточнений',
  solution_limit: 'Не удалось подобрать решение',
  reply_limit: 'Достигнут лимит ответов бота',
  provider_error: 'Ошибка ИИ-провайдера',
  disabled: 'Автоматическая поддержка отключена',
};

export function LiveTicketWorkspace({ initialTicket, initialHistory, user }: Props) {
  const id = initialTicket.id;
  const resolutionQuestionId = useId();
  const queryClient = useQueryClient();
  const detailKey = ticketKeys.detail(id);
  const { data: ticket } = useQuery({
    queryKey: detailKey,
    queryFn: ({ signal }) => getTicket(id, signal),
    initialData: initialTicket,
    refetchInterval: 15_000,
  });
  const refreshTicket = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(id) }),
      queryClient.invalidateQueries({ queryKey: ticketKeys.list('mine') }),
      queryClient.invalidateQueries({ queryKey: ticketKeys.list('queue') }),
    ]);
  }, [id, queryClient]);
  const history = useTicketHistory(id, initialHistory, user, refreshTicket);
  const inFlight = useRef(new Set<string>());
  const [lastAttempt, setLastAttempt] = useState<string>();
  const [lastAccepted, setLastAccepted] = useState<string>();
  const [ticketSearch, setTicketSearch] = useState('');
  const operator = user.role === 'agent';
  const assignedHere = ticket.assigneeId === user.id;
  const recent = useTicketList(operator && !assignedHere ? 'queue' : 'mine');
  const recentTickets = recent.data?.pages.flatMap(page => page.items).filter(({ subject, orderNumber }) =>
    `${subject} ${orderNumber ?? ''}`.toLocaleLowerCase('ru').includes(ticketSearch.trim().toLocaleLowerCase('ru'))) ?? [];
  const readOnlyReason = ticket.status === 'closed' ? 'Заявка закрыта.'
    : operator && !assignedHere ? 'Сообщения может отправлять назначенный оператор.' : undefined;
  const copilotTrigger = operator && !readOnlyReason ? findCopilotTrigger(history.messages) : undefined;
  const draft = useTicketDraft(id, copilotTrigger);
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
    mutationFn: (action: 'claim' | 'close' | TicketResolutionRequest['action']) => {
      if (action === 'claim') return claimTicket(id);
      if (action === 'close') return closeTicket(id);
      return updateTicketResolution(id, action);
    },
    onSettled: refreshTicket,
  });
  const botAction = useMutation({
    mutationFn: (action: BotActionRequest) => sendBotAction(id, action),
    onSuccess: (updatedTicket) => queryClient.setQueryData(detailKey, updatedTicket),
    onSettled: refreshTicket,
  });
  const activeBot = !operator && ticket.botState !== undefined && ticket.botState !== 'closed' && ticket.status !== 'closed';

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
    !(update.variables === 'claim' && assignedHere) &&
    !(update.variables === 'close' && ticket.status === 'closed') &&
    !(update.variables === 'answer' && ticket.status === 'resolved')
  );
  const errorNotice = changeFailed && (
    <p role="alert" className="ticket-action-error text-sm text-error">
      {update.variables === 'claim' && update.error instanceof ApiError && update.error.status === 409
        ? 'Заявку уже взял другой оператор.' : 'Не удалось изменить заявку. Попробуйте ещё раз.'}
    </p>
  );
  const canClaim = operator && ticket.status === 'open' && ticket.assigneeId === null;
  const canClose = operator && assignedHere && ticket.status !== 'closed';
  const actions = canClaim || canClose || (operator && errorNotice) ? (
    <>
      {canClaim && (
        <Button disabled={update.isPending} onClick={() => update.mutate('claim')}>
          <Icon name="arrowRight" />Взять в работу
        </Button>
      )}
      {ticket.status === 'in_progress' && assignedHere && (
        <Button variant="secondary" className="ticket-action--answer" disabled={update.isPending} onClick={() => update.mutate('answer')}>
          <Icon name="check" />Отметить, что ответ дан
        </Button>
      )}
      {canClose && (
        <Dialog title="Закрыть заявку?" triggerLabel="Закрыть заявку" triggerClassName="ticket-action--close"
          disabled={update.isPending} confirm={{ label: 'Всё равно закрыть', onConfirm: () => update.mutate('close') }}>
          Клиент ещё не подтвердил, что вопрос решён. После закрытия переписка будет доступна только для чтения.
        </Dialog>
      )}
      {errorNotice}
    </>
  ) : undefined;
  const resolutionPrompt = !operator && ticket.status === 'resolved' && (
    <div className="resolution-prompt" role="group" aria-labelledby={resolutionQuestionId}>
      <div role="status">
        <p id={resolutionQuestionId} className="resolution-prompt__question">Ваша проблема решена?</p>
        <p className="resolution-prompt__hint">На ответ даётся 2 минуты. Без ответа заявка закроется автоматически.</p>
      </div>
      <div className="resolution-prompt__actions">
        <Button variant="secondary" className="ticket-action--answer" disabled={update.isPending}
          onClick={() => update.mutate('confirm')}>
          <Icon name="check" />Да, решена
        </Button>
        <Button variant="secondary" disabled={update.isPending} onClick={() => update.mutate('continue')}>
          Нет, нужна помощь
        </Button>
      </div>
      {errorNotice}
    </div>
  );
  const botControls = activeBot && (
    <div className="bot-controls" role="group" aria-label="Виртуальный помощник">
      <div className="bot-controls__identity">
        <span className="bot-controls__avatar" aria-hidden="true"><Icon name="orbit" /></span>
        <span>
          <strong>Виртуальный помощник</strong>
          <span className="bot-controls__state" role="status" aria-live="polite">
            {ticket.botState === 'answering' && 'Готовит ответ…'}
            {ticket.botState === 'waiting_customer' && 'Ждём вашего ответа'}
            {ticket.botState === 'awaiting_confirmation' && 'Проверьте, помогло ли решение'}
            {ticket.botState === 'waiting_agent' && 'Оператор подключится, когда освободится'}
          </span>
        </span>
      </div>
      {ticket.botState === 'waiting_agent'
        ? <p className="bot-controls__waiting">Передали обращение оператору. Он подключится к диалогу, как только освободится. Переписка сохранена.</p>
        : <Button variant="secondary" disabled={botAction.isPending}
          onClick={() => botAction.mutate({ action: 'handoff' })}>
          <Icon name="headset" />Позвать оператора
        </Button>}
      {botAction.isError && <p role="alert" className="ticket-action-error text-sm text-error">Не удалось выполнить действие. Попробуйте ещё раз.</p>}
    </div>
  );
  const handoffSummary = operator && ticket.handoff && (
    <section className="handoff-summary" aria-label="Передача от ИИ-помощника">
      <div><Icon name="orbit" /><strong>Передано от ИИ-помощника</strong><span>{handoffReasonLabels[ticket.handoff.reason]}</span></div>
      <p>{ticket.handoff.summary}</p>
    </section>
  );

  return (
    <TicketWorkspace
      ticket={ticket}
      isOperator={operator}
      ticketSearch={ticketSearch}
      onTicketSearchChange={setTicketSearch}
      currentUserId={user.id}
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
      resolutionPrompt={resolutionPrompt}
      botControls={botControls}
      botAction={operator ? undefined : (action) => botAction.mutate(action)}
      botActionPending={botAction.isPending}
      handoffSummary={handoffSummary}
      composer={{
        ...draft,
        draft: draft.draft && { ...draft.draft, category },
        onSend: send,
        readOnlyReason,
        connectionNotice: history.connectionNotice,
        deliveryNotice,
        deliveryNoticeKey: lastAttempt,
        onShowFailed: failedMessage ? showFailedMessage : undefined,
      }}
      newTicketHref={operator ? undefined : '/tickets/new'}
      ticketList={<>
        {recent.isPending && <div role="status" className="ticket-skeleton">Загружаем заявки…</div>}
        {recent.isError && <p role="alert">Не удалось загрузить заявки. <Button variant="secondary" onClick={() => void recent.refetch()}>Повторить</Button></p>}
        {recent.isSuccess && !recentTickets.length && <p role="status" className="p-4 text-center text-sm text-muted">{ticketSearch ? 'Ничего не найдено' : 'Заявок пока нет'}</p>}
        <TicketList tickets={recentTickets} activeTicketId={id} ticketHref={(item) => `/tickets/${item.id}`} />
        {recent.hasNextPage && <Button variant="secondary" className="w-full" disabled={recent.isFetching} onClick={() => void recent.fetchNextPage()}>Показать ещё</Button>}
      </>}
      listLink={operator
        ? { href: assignedHere ? '/desk?scope=mine' : '/desk', label: assignedHere ? 'Назначенные мне' : 'Очередь' }
        : { href: '/tickets', label: 'Мои заявки' }}
    />
  );
}
