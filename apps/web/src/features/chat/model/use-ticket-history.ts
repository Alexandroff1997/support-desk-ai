'use client';

import { socketEvents, socketMessageCreatedSchema, socketTicketStatusChangedSchema, ticketSubscriptionAckSchema, type Message, type MessageHistoryResponse, type User } from '@support-desk/contracts';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useSessionSocket } from '../../../entities/session/model/socket-provider';
import { getTicketMessages } from '../../../entities/ticket/api/tickets';
import { createMessageHistory, messageHistoryReducer } from './message-history';
import { createTicketOutbox } from './ticket-outbox';

const historyRefreshMs = 30_000;

export function useTicketHistory(
  ticketId: string,
  initialHistory: MessageHistoryResponse,
  { id, role }: User,
  refreshTicket: () => void,
) {
  const socket = useSessionSocket();
  const [history, dispatch] = useReducer(messageHistoryReducer, initialHistory, createMessageHistory);
  const [connectionNotice, setConnectionNotice] = useState<string>();
  const [olderStatus, setOlderStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const cursor = useRef(history.cursor);
  const scope = useRef<AbortController | null>(null);
  const inFlight = useRef<{ promise: Promise<void>; requestAnother: () => void } | null>(null);
  const olderPending = useRef(false);
  const outbox = useMemo(() => createTicketOutbox(ticketId, { id, role }), [ticketId, id, role]);

  useLayoutEffect(() => { cursor.current = history.cursor; }, [history.cursor]);

  useEffect(() => {
    outbox.confirm(initialHistory.items);
    dispatch({ type: 'restoreOutgoing', messages: outbox.restore() });
  }, [initialHistory, outbox]);

  const receiveMessages = useCallback((messages: readonly Message[]) => {
    outbox.confirm(messages);
    dispatch({ type: 'received', messages });
  }, [outbox]);

  const catchUp = useCallback((afterCurrent = false) => {
    const controller = scope.current;
    if (!controller || controller.signal.aborted) return;
    const { signal } = controller;
    if (inFlight.current) {
      if (afterCurrent) inFlight.current.requestAnother();
      return inFlight.current.promise;
    }

    let refreshAgain = false;
    async function loadPages() {
      let afterSeq = cursor.current;
      while (!signal.aborted) {
        const page = await getTicketMessages(ticketId, { afterSeq }, signal);
        if (signal.aborted) return;
        receiveMessages(page.items);
        if (page.nextSeq === null || page.nextSeq <= afterSeq) return;
        afterSeq = page.nextSeq;
      }
    }

    async function refreshHistory() {
      do {
        refreshAgain = false;
        await loadPages();
      } while (refreshAgain && !signal.aborted);
    }

    const promise = refreshHistory().catch(() => {
      // Try again on the next reconnect, focus, or scheduled refresh.
    }).finally(() => {
      if (inFlight.current?.promise === promise) inFlight.current = null;
    });
    inFlight.current = { promise, requestAnother: () => { refreshAgain = true; } };
    return promise;
  }, [receiveMessages, ticketId]);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    let generation = 0;
    let subscription: 'idle' | 'joining' | 'joined' = 'idle';
    let buffer: Message[] = [];

    function receive(input: unknown) {
      const parsed = socketMessageCreatedSchema.safeParse(input);
      if (!parsed.success || parsed.data.ticketId !== ticketId) return;
      if (subscription === 'joined') receiveMessages([parsed.data]);
      else buffer.push(parsed.data);
    }

    function receiveStatusChange(input: unknown) {
      const parsed = socketTicketStatusChangedSchema.safeParse(input);
      if (parsed.success && parsed.data.ticketId === ticketId) refreshTicket();
    }

    function receiveQueueChange() {
      refreshTicket();
    }

    async function join() {
      if (!socket.connected || subscription !== 'idle') return;
      subscription = 'joining';
      const connection = generation;
      const isCurrent = () => !controller.signal.aborted && generation === connection;
      try {
        const response = await socket.timeout(5_000).emitWithAck(socketEvents.subscribe, { ticketId });
        if (!isCurrent()) return;
        const ack = ticketSubscriptionAckSchema.safeParse(response);
        if (!ack.success || !ack.data.ok || ack.data.ticketId !== ticketId) {
          subscription = 'idle';
          void catchUp();
          return;
        }
        refreshTicket();
        // A refresh already in flight may have started before joining the room.
        if (inFlight.current) await inFlight.current.promise;
        if (!isCurrent()) return;
        await catchUp();
        if (!isCurrent()) return;
        receiveMessages(buffer);
        buffer = [];
        subscription = 'joined';
        setConnectionNotice(undefined);
      } catch {
        if (isCurrent()) {
          subscription = 'idle';
          void catchUp();
        }
      }
    }

    function disconnect() {
      setConnectionNotice(navigator.onLine ? 'Восстанавливаем соединение…' : 'Нет подключения к сети');
      generation += 1;
      buffer = [];
      subscription = 'idle';
      // A server-initiated disconnect can indicate a revoked session.
      if (!socket.active && navigator.onLine) void catchUp();
    }

    function connectionError(error: Error) {
      setConnectionNotice('Сообщения могут приходить с задержкой');
      if (error.message === 'UNAUTHENTICATED') void catchUp();
    }

    function refresh() {
      if (!navigator.onLine) return;
      if (!socket.active) socket.connect();
      if (socket.connected && subscription === 'idle') void join();
      else if (subscription !== 'joining') void catchUp();
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') refresh();
    }

    const goOffline = () => { setConnectionNotice('Нет подключения к сети'); socket.disconnect(); };
    // Register the listener before asking the server to join the ticket room.
    socket.on(socketEvents.messageCreated, receive);
    socket.on(socketEvents.ticketStatusChanged, receiveStatusChange);
    socket.on(socketEvents.ticketQueueChanged, receiveQueueChange);
    socket.on('connect', join);
    socket.on('disconnect', disconnect);
    socket.on('connect_error', connectionError);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', goOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = window.setInterval(onVisibilityChange, historyRefreshMs);
    if (navigator.onLine) socket.connect();

    return () => {
      controller.abort();
      scope.current = null;
      inFlight.current = null;
      olderPending.current = false;
      socket.off(socketEvents.messageCreated, receive);
      socket.off(socketEvents.ticketStatusChanged, receiveStatusChange);
      socket.off(socketEvents.ticketQueueChanged, receiveQueueChange);
      socket.off('connect', join);
      socket.off('disconnect', disconnect);
      socket.off('connect_error', connectionError);
      // Closing the transport removes the room membership before switching tickets.
      socket.disconnect();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', goOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(timer);
    };
  }, [catchUp, receiveMessages, refreshTicket, socket, ticketId]);

  useEffect(() => {
    if (history.hasGap && navigator.onLine) void catchUp(true);
  }, [catchUp, history.hasGap, history.pendingMessages]);

  async function loadOlder() {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || history.previousSeq === null || olderPending.current) return;
    olderPending.current = true;
    setOlderStatus('loading');
    try {
      const page = await getTicketMessages(ticketId, { beforeSeq: history.previousSeq }, signal);
      if (signal.aborted) return;
      outbox.confirm(page.items);
      dispatch({ type: 'older', page });
      setOlderStatus('idle');
    } catch {
      if (!signal.aborted) setOlderStatus('error');
    } finally {
      if (!signal.aborted) olderPending.current = false;
    }
  }

  return {
    connectionNotice,
    messages: history.messages,
    latestMessage: history.pendingMessages.at(-1) ?? history.messages.at(-1),
    outgoingMessages: history.outgoingMessages,
    hasOlder: history.previousSeq !== null,
    olderStatus,
    loadOlder,
    dispatch,
    receiveMessages,
    rememberOutgoing: outbox.remember,
  };
}
