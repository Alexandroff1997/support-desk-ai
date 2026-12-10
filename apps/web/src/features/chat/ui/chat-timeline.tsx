import type { Message } from '@support-desk/contracts';
import { Fragment } from 'react';
import { MessageBubble } from '../../../entities/message/ui/message-bubble';
import { Button } from '../../../shared/ui/button';
import { EmptyState } from '../../../shared/ui/empty-state';
import { messageKey, type OutgoingMessage } from '../model/message-history';
import { messageDay, messageGroupPosition } from '../../../entities/message/model/message-grouping';

const dayFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function ChatTimeline({ messages, currentUserId, onRetry }: {
  messages: readonly (Message | OutgoingMessage)[];
  currentUserId: string;
  onRetry?: (message: OutgoingMessage) => void;
}) {
  if (!messages.length) return <EmptyState title="Сообщений пока нет" />;

  return (
    <ol role="list" aria-label="История сообщений" className="chat-timeline">
      {messages.map((message, index) => {
        const key = messageKey(message);
        const outgoing = 'delivery' in message ? message : null;
        const previous = messages[index - 1];
        const groupPosition = messageGroupPosition(message, previous, messages[index + 1]);
        const startsDay = !previous || messageDay(previous) !== messageDay(message);
        return (
          <Fragment key={key}>
            {startsDay && (
              <li className="chat-date-divider"><time dateTime={messageDay(message)}>{dayFormatter.format(new Date(message.createdAt))}</time></li>
            )}
            <li className={`message-row${!startsDay && (groupPosition === 'first' || groupPosition === 'single') ? ' message-row--start' : ''}`} data-message-id={key} tabIndex={outgoing?.delivery === 'failed' ? -1 : undefined}>
              <MessageBubble
                message={message}
                outgoing={message.authorId === currentUserId}
                groupPosition={groupPosition}
                delivery={outgoing?.delivery}
                footer={outgoing?.delivery === 'pending' ? (
                  <span role="status" className="sr-only">Отправляется…</span>
                ) : outgoing?.delivery === 'failed' && (
                  <div className="bubble-delivery">
                    <span role="status" className="text-error">Не удалось отправить</span>
                    {onRetry && (
                      <Button variant="secondary" onClick={() => onRetry(outgoing)}>Повторить</Button>
                    )}
                  </div>
                )}
              />
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
