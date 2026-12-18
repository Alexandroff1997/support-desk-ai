import type { TicketSummary } from '@support-desk/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSyncExternalStore, type ReactNode } from 'react';
import { getTicket, getTicketMessages } from '../../entities/ticket/api/tickets';
import { ticketKeys } from '../../entities/ticket/model/ticket-keys';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';
import { ChatScrollRegion } from '../../features/chat/ui/chat-scroll-region';
import { ChatTimeline } from '../../features/chat/ui/chat-timeline';
import { messageKey } from '../../features/chat/model/message-history';
import { Button } from '../../shared/ui/button';
import { EmptyState } from '../../shared/ui/empty-state';

const desktop = '(min-width: 768px)';

function subscribe(listener: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function readDesktop() {
  return window.matchMedia(desktop).matches;
}

type PreviewProps = { ticket: TicketSummary; operatorId: string; claim?: ReactNode };

export function TicketPreview(props: PreviewProps) {
  const visible = useSyncExternalStore(subscribe, readDesktop, () => false);
  return visible ? <PreviewContent {...props} /> : null;
}

function PreviewContent({ ticket, operatorId, claim }: PreviewProps) {
  const { id, subject, orderNumber, status, updatedAt } = ticket;
  const preview = useQuery({
    queryKey: [...ticketKeys.detail(id), 'preview', updatedAt],
    queryFn: async ({ signal }) => {
      const [detail, history] = await Promise.all([
        getTicket(id, signal), getTicketMessages(id, null, signal),
      ]);
      return { detail, history };
    },
  });
  const messages = preview.data?.history.items ?? [];
  const first = messages.at(0);
  const last = messages.at(-1);
  const href = `/tickets/${id}`;

  return (
    <section className="desk-preview" aria-label="Просмотр заявки">
      <header>
        <div>
          <h2>{subject}</h2>
          {orderNumber !== null && <p>Заказ №{orderNumber}</p>}
        </div>
        <TicketStatus status={status} />
      </header>
      <ChatScrollRegion firstId={first && messageKey(first)} lastId={last && messageKey(last)}>
        {preview.isPending && <div role="status" className="ticket-skeleton">Загружаем переписку…</div>}
        {preview.isError && <EmptyState title="Не удалось загрузить переписку"
          action={<Button variant="secondary" onClick={() => void preview.refetch()}>Повторить</Button>} />}
        {preview.isSuccess && (messages.length
          ? <ChatTimeline messages={messages} currentUserId={operatorId} />
          : <p className="desk-description">{preview.data.detail.description}</p>)}
      </ChatScrollRegion>
      <footer>
        {claim ?? <Link className="app-action bg-action text-on-action hover:bg-action-hover" href={href}>Открыть диалог</Link>}
      </footer>
    </section>
  );
}
