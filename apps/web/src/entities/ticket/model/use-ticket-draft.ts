'use client';

import { draftResponseSchema, socketDraftUpdatedSchema, socketEvents } from '@support-desk/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { browserClient } from '../../../shared/api/browser-client';
import { useSessionSocket } from '../../session/model/socket-provider';
import { ticketPath } from '../api/tickets';

export function useTicketDraft(ticketId: string, sourceId: string | undefined) {
  const socket = useSessionSocket();
  const query = useQuery({
    queryKey: ['tickets', 'draft', ticketId, sourceId],
    enabled: sourceId !== undefined,
    queryFn: ({ signal }) => browserClient(`${ticketPath(ticketId)}/draft`, draftResponseSchema, { signal }),
    refetchInterval: ({ state }) => (
      state.status === 'error' || state.data?.draft?.sourceMessageId === sourceId ? false : 4_000
    ),
  });

  const { refetch } = query;
  useEffect(() => {
    if (!sourceId) return;

    function onDraft(input: unknown) {
      const parsed = socketDraftUpdatedSchema.safeParse(input);
      if (parsed.success && parsed.data.ticketId === ticketId && parsed.data.sourceMessageId === sourceId) {
        void refetch();
      }
    }

    socket.on(socketEvents.draftUpdated, onDraft);
    return () => { socket.off(socketEvents.draftUpdated, onDraft); };
  }, [refetch, socket, sourceId, ticketId]);

  if (!sourceId) return {};
  const draft = query.data?.draft;
  if (draft?.sourceMessageId === sourceId && draft.ticketId === ticketId) {
    return { draft: { text: draft.text, source: draft.citations?.map(({ title }) => title).join(', ') } };
  }

  return {
    draftNotice: query.isFetching ? 'Проверяем ИИ-черновик…'
      : query.isError ? 'Не удалось загрузить ИИ-черновик.'
        : 'ИИ-черновик пока не готов.',
    onRefreshDraft: query.isFetching ? undefined : () => { void refetch(); },
  };
}
