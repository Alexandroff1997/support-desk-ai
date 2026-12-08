import type { Message } from '@support-desk/contracts';
import { MessageBubble } from '../../../entities/message/ui/message-bubble';
import { EmptyState } from '../../../shared/ui/empty-state';

export function ChatTimeline({ messages }: { messages: readonly Message[] }) {
  if (!messages.length) return <EmptyState title="Сообщений пока нет" />;

  return (
    <ol role="list" aria-label="История сообщений" className="chat-timeline">
      {messages.map((message) => (
        <li key={message.id} data-message-id={message.id}>
          <MessageBubble message={message} />
        </li>
      ))}
    </ol>
  );
}
