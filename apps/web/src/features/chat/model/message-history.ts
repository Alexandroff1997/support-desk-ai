import type { Message, MessageHistoryResponse } from '@support-desk/contracts';

export type OutgoingMessage = Pick<Message, 'authorId' | 'authorRole' | 'clientMessageId' | 'text' | 'createdAt'> & {
  delivery: 'pending' | 'failed' | 'confirmed';
  storageUnavailable?: boolean;
};

export type MessageHistoryState = {
  messages: readonly Message[];
  outgoingMessages: readonly OutgoingMessage[];
  cursor: number;
  previousSeq: number | null;
  hasGap: boolean;
  pendingMessages: readonly Message[];
};

export type MessageHistoryAction =
  | { type: 'received'; messages: readonly Message[] }
  | { type: 'older'; page: MessageHistoryResponse }
  | { type: 'restoreOutgoing'; messages: readonly OutgoingMessage[] }
  | { type: 'sendStarted'; message: OutgoingMessage }
  | { type: 'sendRetried'; clientMessageId: string }
  | { type: 'sendFailed'; clientMessageId: string };

export function messageKey(message: Pick<Message, 'authorId' | 'clientMessageId'>) {
  return `${message.authorId}:${message.clientMessageId}`;
}

function mergeMessages(...groups: readonly (readonly Message[])[]): Message[] {
  const bySeq = new Map<number, Message>();
  for (const group of groups) {
    for (const item of group) {
      if (!bySeq.has(item.seq)) bySeq.set(item.seq, item);
    }
  }
  return [...bySeq.values()].sort((left, right) => left.seq - right.seq);
}

export function createMessageHistory(snapshot: MessageHistoryResponse): MessageHistoryState {
  const messages = mergeMessages(snapshot.items);
  return {
    messages,
    outgoingMessages: [],
    cursor: messages.at(-1)?.seq ?? 0,
    previousSeq: snapshot.previousSeq,
    hasGap: false,
    pendingMessages: [],
  };
}

export function messageHistoryReducer(
  state: MessageHistoryState,
  action: MessageHistoryAction,
): MessageHistoryState {
  if (action.type === 'restoreOutgoing') {
    const known = new Set([...state.messages, ...state.pendingMessages, ...state.outgoingMessages].map(messageKey));
    const restored = action.messages.filter((message) => !known.has(messageKey(message)));
    return {
      ...state,
      outgoingMessages: [...restored.map((message) => ({ ...message, delivery: 'failed' as const })), ...state.outgoingMessages],
    };
  }

  if (action.type === 'sendStarted') {
    return { ...state, outgoingMessages: [...state.outgoingMessages, action.message] };
  }

  if (action.type === 'sendRetried' || action.type === 'sendFailed') {
    const expected = action.type === 'sendRetried' ? 'failed' : 'pending';
    return {
      ...state,
      outgoingMessages: state.outgoingMessages.map((message) =>
        message.clientMessageId === action.clientMessageId && message.delivery === expected
          ? { ...message, delivery: action.type === 'sendRetried' ? 'pending' : 'failed' }
          : message),
    };
  }

  if (action.type === 'older') {
    const visibleKeys = new Set(action.page.items.map(messageKey));
    return {
      ...state,
      messages: mergeMessages(state.messages, action.page.items),
      outgoingMessages: state.outgoingMessages.filter((message) => !visibleKeys.has(messageKey(message))),
      previousSeq: action.page.previousSeq,
    };
  }

  const latest = action.messages.filter(({ seq }) => seq > state.cursor);
  const replayedKeys = new Set(action.messages.filter(({ seq }) => seq <= state.cursor).map(messageKey));
  if (!latest.length && !state.outgoingMessages.some((message) => replayedKeys.has(messageKey(message)))) return state;

  const pending = mergeMessages(
    state.pendingMessages,
    latest,
  );
  let contiguous = 0;
  while (pending[contiguous]?.seq === state.cursor + contiguous + 1) contiguous += 1;
  const visible = pending.slice(0, contiguous);
  const pendingMessages = pending.slice(contiguous);
  const visibleKeys = new Set(visible.map(messageKey));
  const pendingKeys = new Set(pendingMessages.map(messageKey));
  const outgoingMessages = state.outgoingMessages.flatMap((message): OutgoingMessage[] => {
    const key = messageKey(message);
    if (visibleKeys.has(key) || replayedKeys.has(key)) return [];
    // Keep the bubble in place until earlier sequence numbers are recovered.
    return [pendingKeys.has(key) ? { ...message, delivery: 'confirmed' } : message];
  });

  return {
    ...state,
    messages: contiguous ? [...state.messages, ...visible] : state.messages,
    outgoingMessages,
    cursor: state.cursor + contiguous,
    hasGap: pendingMessages.length > 0,
    pendingMessages,
  };
}
