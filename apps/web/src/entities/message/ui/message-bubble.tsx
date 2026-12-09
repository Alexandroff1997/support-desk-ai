import type { Message } from '@support-desk/contracts';
import type { ReactNode } from 'react';
import { Icon } from '../../../shared/ui/icon';

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

export function MessageBubble({ message, footer }: {
  message: Pick<Message, 'authorRole' | 'createdAt' | 'text'>;
  footer?: ReactNode;
}) {
  const agent = message.authorRole === 'agent';
  const time = <time dateTime={message.createdAt}>{timeFormatter.format(new Date(message.createdAt))}</time>;

  return (
    <article className={`bubble ${agent ? 'bubble--agent' : ''}`}>
      <span className="bubble-avatar"><Icon name={agent ? 'headset' : 'user'} /></span>
      <div className="bubble-content">
        <div className="bubble-meta">
          {agent && time}
          <span>{agent ? 'Оператор' : 'Клиент'}</span>
          {!agent && time}
        </div>
        <p className="bubble-text">{message.text}</p>
        {footer}
      </div>
    </article>
  );
}
