'use client';

import { draftResponseSchema, socketDraftUpdatedSchema, socketEvents, type Message } from '@support-desk/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { browserClient } from '../../../shared/api/browser-client';
import { useSessionSocket } from '../../../entities/session/model/socket-provider';
import { ticketPath } from '../../../entities/ticket/api/endpoints';

export function useTicketDraft(ticketId: string, trigger: Pick<Message, 'id' | 'seq'> | undefined) {
  const socket = useSessionSocket();
  const queryClient = useQueryClient();
  const sourceId = trigger?.id;
  const queryKey = useMemo(() => ['tickets', 'draft', ticketId, sourceId] as const, [sourceId, ticketId]);
  const query = useQuery({
    queryKey,
    enabled: sourceId !== undefined,
    queryFn: ({ signal }) => browserClient(`${ticketPath(ticketId)}/draft`, draftResponseSchema, { signal }),
    placeholderData: (previous, previousQuery) => previousQuery?.queryKey[2] === ticketId ? previous : undefined,
    refetchInterval: ({ state }) => {
      const draft = state.data?.draft;
      const current = draft && draft.sourceMessageId === sourceId && draft.ticketId === ticketId
        && (draft.triggerSeq === undefined || draft.triggerSeq === trigger?.seq);
      return state.status === 'error' || current ? false : 4_000;
    },
  });

  const { refetch } = query;
  useEffect(() => {
    if (!sourceId) return;

    async function refresh() {
      await queryClient.cancelQueries({ queryKey, exact: true });
      await queryClient.invalidateQueries({ queryKey, exact: true });
    }

    function onDraft(input: unknown) {
      const parsed = socketDraftUpdatedSchema.safeParse(input);
      if (parsed.success && parsed.data.ticketId === ticketId && parsed.data.sourceMessageId === sourceId) {
        void refresh();
      }
    }

    socket.on(socketEvents.draftUpdated, onDraft);
    socket.on('connect', refresh);
    return () => {
      socket.off(socketEvents.draftUpdated, onDraft);
      socket.off('connect', refresh);
    };
  }, [queryClient, queryKey, socket, sourceId, ticketId]);

  if (!sourceId) return {};
  const draft = query.data?.draft;
  if (draft?.ticketId === ticketId && !query.isError) {
    const stale = draft.sourceMessageId !== sourceId
      || (draft.triggerSeq !== undefined && draft.triggerSeq !== trigger?.seq);
    return { draft: { ...draft, stale } };
  }

  return {
    draftNotice: query.isFetching ? 'Проверяем ИИ-черновик…'
      : query.isError ? 'Не удалось загрузить ИИ-черновик.'
        : 'ИИ-черновик пока не готов.',
    onRefreshDraft: query.isFetching ? undefined : () => { void refetch(); },
  };
}
