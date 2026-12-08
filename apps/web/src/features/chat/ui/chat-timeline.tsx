import type { Message } from '@support-desk/contracts';
import { MessageBubble } from '../../../entities/message/ui/message-bubble';
import { EmptyState } from '../../../shared/ui/empty-state';

type ChatTimelineProps = {
  messages: readonly Message[];
  viewerId?: Message['authorId'];
};

export function ChatTimeline({ messages, viewerId }: ChatTimelineProps) {
  if (messages.length === 0) {
    return <EmptyState title="Сообщений пока нет" />;
  }

  return (
    <ol role="list" aria-label="История сообщений" className="grid gap-5">
      {messages.map((message) => (
        <li key={message.id} className="min-w-0">
          <MessageBubble message={message} outgoing={message.authorId === viewerId} />
        </li>
      ))}
    </ol>
  );
}
