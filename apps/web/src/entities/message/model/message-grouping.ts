import type { Message } from '@support-desk/contracts';

type GroupableMessage = Pick<Message, 'authorId' | 'authorRole' | 'createdAt'>;
export type MessageGroupPosition = 'single' | 'first' | 'middle' | 'last';

export function messageDay(message: Pick<Message, 'createdAt'>) {
  return new Date(message.createdAt).toISOString().slice(0, 10);
}

function sameGroup(first: GroupableMessage, second: GroupableMessage | undefined) {
  return second !== undefined && first.authorId === second.authorId &&
    first.authorRole === second.authorRole && messageDay(first) === messageDay(second);
}

export function messageGroupPosition(message: GroupableMessage, previous?: GroupableMessage, next?: GroupableMessage): MessageGroupPosition {
  const follows = sameGroup(message, previous);
  const continues = sameGroup(message, next);
  return follows ? (continues ? 'middle' : 'last') : (continues ? 'first' : 'single');
}
