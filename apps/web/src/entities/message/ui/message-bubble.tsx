import type { Message } from '@support-desk/contracts';

const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

type MessageBubbleProps = {
  message: Message;
  outgoing: boolean;
};

export function MessageBubble({ message, outgoing }: MessageBubbleProps) {
  const author = message.authorRole === 'agent' ? 'Оператор' : 'Клиент';
  const time = timeFormatter.format(new Date(message.createdAt));

  return (
    <article className={`w-fit max-w-[min(100%,32rem)] ${outgoing ? 'ml-auto' : 'mr-auto'}`}>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-muted">
        <span className="font-semibold text-foreground">{outgoing ? 'Вы' : author}</span>
        <time dateTime={message.createdAt}>{time}</time>
      </div>
      <p
        className={`rounded-xl px-4 py-3 leading-relaxed whitespace-pre-wrap wrap-anywhere ${outgoing ? 'rounded-tr-sm bg-message-outgoing' : 'rounded-tl-sm bg-message-incoming'}`}
      >
        {message.text}
      </p>
    </article>
  );
}
