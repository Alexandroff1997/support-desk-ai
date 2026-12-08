import type { Message, Ticket } from '@support-desk/contracts';
import { ChatTimeline } from '../../features/chat/ui/chat-timeline';
import { Dialog } from '../../shared/ui/dialog';
import { Input } from '../../shared/ui/input';

const statusLabels: Record<Ticket['status'], string> = {
  open: 'Открыта',
  in_progress: 'В работе',
  resolved: 'Решена',
  closed: 'Закрыта',
};

type TicketWorkspaceProps = {
  ticket: Ticket;
  messages: readonly Message[];
  viewerId: Message['authorId'];
};

export function TicketWorkspace({ ticket, messages, viewerId }: TicketWorkspaceProps) {
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {ticket.orderNumber !== null && (
            <p className="mb-2 text-sm font-semibold text-action">Заказ №{ticket.orderNumber}</p>
          )}
          <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">
            {ticket.subject}
          </h1>
        </div>
        <Dialog title="Детали заявки" triggerLabel="Детали заявки">
          <p className="mb-4 text-muted wrap-anywhere">{ticket.description}</p>
          {ticket.orderNumber !== null && (
            <label className="grid gap-2 text-sm font-medium">
              Номер заказа
              <Input readOnly value={ticket.orderNumber} />
            </label>
          )}
        </Dialog>
      </div>

      <section aria-labelledby="conversation-title" className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <h2 id="conversation-title" className="text-lg font-semibold">Переписка</h2>
          <span className="inline-flex items-center gap-2 rounded-full bg-message-outgoing px-3 py-1 text-sm font-semibold text-action">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {statusLabels[ticket.status]}
          </span>
        </div>
        <div className="p-4 sm:p-6">
          <ChatTimeline messages={messages} viewerId={viewerId} />
        </div>
      </section>
    </>
  );
}
