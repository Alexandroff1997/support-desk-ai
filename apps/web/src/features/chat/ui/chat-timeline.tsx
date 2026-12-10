import type { Message } from '@support-desk/contracts';
import { MessageBubble } from '../../../entities/message/ui/message-bubble';
import { Button } from '../../../shared/ui/button';
import { EmptyState } from '../../../shared/ui/empty-state';
import { messageKey, type OutgoingMessage } from '../model/message-history';

export function ChatTimeline({ messages, onRetry }: {
  messages: readonly (Message | OutgoingMessage)[];
  onRetry?: (message: OutgoingMessage) => void;
}) {
  if (!messages.length) return <EmptyState title="Сообщений пока нет" />;

  return (
    <ol role="list" aria-label="История сообщений" className="chat-timeline">
      {messages.map((message) => {
        const key = messageKey(message);
        const outgoing = 'delivery' in message ? message : null;
        return (
          <li key={key} data-message-id={key} tabIndex={outgoing?.delivery === 'failed' ? -1 : undefined}>
            <MessageBubble
              message={message}
              footer={outgoing && outgoing.delivery !== 'confirmed' && (
                <div className="bubble-delivery">
                  {outgoing.delivery === 'pending' ? (
                    <span role="status" className="text-muted">Отправляется…</span>
                  ) : (
                    <>
                      <span role="status" className="text-error">Не удалось отправить</span>
                      {onRetry && (
                        <Button variant="secondary" onClick={() => onRetry(outgoing)}>Повторить</Button>
                      )}
                    </>
                  )}
                </div>
              )}
            />
          </li>
        );
      })}
    </ol>
  );
}
