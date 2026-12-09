import type { Message, MessageHistoryResponse } from '@support-desk/contracts';

export type MessageHistoryState = {
  messages: readonly Message[];
  cursor: number;
  previousSeq: number | null;
  hasGap: boolean;
  pendingMessages: readonly Message[];
};

export type MessageHistoryAction =
  | { type: 'received'; messages: readonly Message[] }
  | { type: 'older'; page: MessageHistoryResponse };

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
  if (action.type === 'older') {
    return {
      ...state,
      messages: mergeMessages(state.messages, action.page.items),
      previousSeq: action.page.previousSeq,
    };
  }

  const latest = action.messages.filter(({ seq }) => seq > state.cursor);
  if (!latest.length) return state;

  const pending = mergeMessages(
    state.pendingMessages,
    latest,
  );
  let contiguous = 0;
  while (pending[contiguous]?.seq === state.cursor + contiguous + 1) contiguous += 1;
  const pendingMessages = pending.slice(contiguous);

  return {
    ...state,
    messages: contiguous ? [...state.messages, ...pending.slice(0, contiguous)] : state.messages,
    cursor: state.cursor + contiguous,
    hasGap: pendingMessages.length > 0,
    pendingMessages,
  };
}
