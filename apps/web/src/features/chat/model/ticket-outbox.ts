import { messageSchema, type Message, type User } from '@support-desk/contracts';
import type { OutgoingMessage } from './message-history';

const storedMessageSchema = messageSchema.pick({ clientMessageId: true, createdAt: true, text: true });
type StoredMessage = Pick<OutgoingMessage, 'clientMessageId' | 'createdAt' | 'text'>;

export function createTicketOutbox(ticketId: string, author: Pick<User, 'id' | 'role'>) {
  const key = `support-desk:outbox:${author.id}:${ticketId}`;

  function read(): StoredMessage[] {
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      if (!Array.isArray(raw)) return [];
      return raw.flatMap((value) => {
        const parsed = storedMessageSchema.safeParse(value);
        return parsed.success ? [parsed.data] : [];
      });
    } catch {
      return [];
    }
  }

  function write(messages: readonly StoredMessage[]): boolean {
    try {
      if (messages.length) sessionStorage.setItem(key, JSON.stringify(messages));
      else sessionStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  return {
    restore(): OutgoingMessage[] {
      return read().map((message) => ({
        ...message, authorId: author.id, authorRole: author.role, delivery: 'failed',
      }));
    },
    remember({ clientMessageId, createdAt, text }: OutgoingMessage): boolean {
      const remaining = read().filter((message) => message.clientMessageId !== clientMessageId);
      return write([...remaining, { clientMessageId, createdAt, text }]);
    },
    confirm(messages: readonly Message[]): void {
      const ids = new Set(messages.filter(({ authorId }) => authorId === author.id).map(({ clientMessageId }) => clientMessageId));
      if (!ids.size) return;
      const saved = read();
      const remaining = saved.filter(({ clientMessageId }) => !ids.has(clientMessageId));
      if (remaining.length !== saved.length) write(remaining);
    },
  };
}
