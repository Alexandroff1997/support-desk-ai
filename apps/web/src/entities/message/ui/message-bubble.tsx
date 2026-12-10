import type { Message } from '@support-desk/contracts';
import type { ReactNode } from 'react';
import type { MessageGroupPosition } from '../model/message-grouping';
import { Icon } from '../../../shared/ui/icon';

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

export function MessageBubble({ message, outgoing, groupPosition, delivery, footer }: {
  message: Pick<Message, 'authorRole' | 'createdAt' | 'text'>;
  outgoing: boolean;
  groupPosition: MessageGroupPosition;
  delivery?: 'pending' | 'failed' | 'confirmed';
  footer?: ReactNode;
}) {
  const agent = message.authorRole === 'agent';
  const time = timeFormatter.format(new Date(message.createdAt));

  return (
    <article className="bubble" data-direction={outgoing ? 'outgoing' : 'incoming'} data-group-position={groupPosition}
      aria-label={`${agent ? 'Оператор' : 'Клиент'}, ${time}`}>
      <div className="bubble-text">
        {(groupPosition === 'last' || groupPosition === 'single') && (
          <span className="bubble-avatar" aria-hidden="true"><Icon name={agent ? 'headset' : 'user'} /></span>
        )}
        <p>{message.text}</p>
        <span className="bubble-meta">
          <time dateTime={message.createdAt}>{time}</time>
          {outgoing && delivery !== 'failed' && (
            <span className="bubble-receipt" aria-label={delivery === 'pending' ? 'Отправляется' : 'Отправлено'} title={delivery === 'pending' ? 'Отправляется' : 'Отправлено'}>
              <Icon name={delivery === 'pending' ? 'clock' : 'check'} />
            </span>
          )}
        </span>
      </div>
      {footer}
    </article>
  );
}
