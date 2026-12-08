import type { Message, Ticket } from '@support-desk/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';
import { ChatTimeline } from '../../features/chat/ui/chat-timeline';
import { MessageComposer } from '../../features/chat/ui/message-composer';
import { Dialog } from '../../shared/ui/dialog';
import { Input } from '../../shared/ui/input';

const navLinkClass = 'inline-flex min-h-11 min-w-11 items-center rounded-sm text-sm font-semibold text-action underline-offset-4 hover:underline hover:text-action-hover';
const assistantTitleId = 'ticket-assistant-title';

type NavigationLink = { href: string; label: string };

type TicketWorkspaceProps = {
  ticket: Ticket;
  messages: readonly Message[];
  viewerId: Message['authorId'];
  ticketList: ReactNode;
  listLink: NavigationLink;
  roleLink: NavigationLink;
  assistant?: ReactNode;
};

export function TicketWorkspace({ ticket, messages, viewerId, ticketList, listLink, roleLink, assistant }: TicketWorkspaceProps) {
  return (
    <div className={`content-container ticket-workspace ${assistant ? 'ticket-workspace--operator' : 'ticket-workspace--customer'}`}>
      <aside aria-label="Заявки" className="ticket-sidebar rounded-2xl border border-border bg-surface p-3">
        <h2 className="mb-3 text-lg font-semibold">Заявки</h2>
        {ticketList}
      </aside>

      <section aria-labelledby="ticket-subject" className="ticket-chat overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="grid gap-2 border-b border-border px-3 pb-3 sm:px-5">
          <nav aria-label="Навигация по демо" className="flex flex-wrap items-center justify-between gap-x-3">
            <Link href={listLink.href} className={navLinkClass}>{listLink.label}</Link>
            <Link href={roleLink.href} className={navLinkClass}>{roleLink.label}</Link>
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 flex-[1_1_15rem] flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:justify-start">
              <div className="min-w-0">
                {ticket.orderNumber !== null && (
                  <p className="text-sm font-semibold text-action">Заказ №{ticket.orderNumber}</p>
                )}
                <h1 id="ticket-subject" className="text-xl font-semibold tracking-tight wrap-anywhere sm:text-2xl">
                  {ticket.subject}
                </h1>
              </div>
              <TicketStatus status={ticket.status} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Dialog title="Детали заявки" triggerLabel="Детали заявки">
                <p className="mb-4 text-muted wrap-anywhere">{ticket.description}</p>
                {ticket.orderNumber !== null && (
                  <label className="grid gap-2 text-sm font-medium">
                    Номер заказа
                    <Input readOnly value={ticket.orderNumber} />
                  </label>
                )}
              </Dialog>
              {assistant && (
                <div className="ticket-assistant-trigger">
                  <Dialog
                    title="Помощник"
                    triggerLabel="Помощник"
                    inlinePanel={{ mediaQuery: '(min-width: 64rem)', focusId: assistantTitleId }}
                  >
                    {assistant}
                  </Dialog>
                </div>
              )}
            </div>
          </div>
        </div>
        <div role="region" aria-label="История переписки" tabIndex={0} className="min-w-0 overflow-y-auto overscroll-contain p-3 focus-visible:-outline-offset-2 sm:p-5">
          <ChatTimeline messages={messages} viewerId={viewerId} />
        </div>
        <MessageComposer key={ticket.id} />
      </section>

      {assistant && (
        <aside aria-label="Помощник" className="ticket-assistant rounded-2xl border border-border bg-surface p-4">
          <h2 id={assistantTitleId} tabIndex={-1} className="mb-4 rounded-sm text-lg font-semibold">Помощник</h2>
          {assistant}
        </aside>
      )}
    </div>
  );
}
