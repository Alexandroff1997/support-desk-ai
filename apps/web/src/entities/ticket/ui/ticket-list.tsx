import type { TicketSummary } from '@support-desk/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '../../../shared/ui/icon';
import { TicketStatus } from './ticket-status';

const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

type TicketListProps = {
  tickets: readonly TicketSummary[];
  ticketHref: (ticket: TicketSummary) => string;
  activeTicketId?: TicketSummary['id'];
  showTable?: boolean;
  renderAction?: (ticket: TicketSummary) => ReactNode;
};

export function TicketList({ tickets, ticketHref, activeTicketId, showTable = false, renderAction }: TicketListProps) {
  if (activeTicketId) {
    return (
      <ul aria-label="Недавние диалоги" className="recent-tickets">
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <Link href={ticketHref(ticket)} title={ticket.subject} aria-current={ticket.id === activeTicketId ? 'page' : undefined}>
              <Icon name="chat" />
              <span><b>{ticket.subject}</b><TicketStatus status={ticket.status} /></span>
              <time dateTime={ticket.updatedAt}>{time.format(new Date(ticket.updatedAt))}</time>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <ul role="list" className={`grid gap-3 ${showTable ? 'md:hidden' : ''}`}>
        {tickets.map((ticket) => (
          <li key={ticket.id} className="app-panel min-w-0 overflow-hidden">
            <Link
              href={ticketHref(ticket)}
              className="flex min-h-(--support-control-height) items-center gap-3 p-4 focus-visible:-outline-offset-2 hover:bg-panel sm:px-5"
            >
              <Icon name="chat" className="size-6 shrink-0 text-muted" />
              <span className="grid min-w-0 flex-1 justify-items-start gap-2">
                <span className="font-semibold wrap-anywhere">{ticket.subject}</span>
                <TicketStatus status={ticket.status} />
              </span>
            </Link>
            {renderAction && <div className="px-4 pb-4 sm:px-5">{renderAction(ticket)}</div>}
          </li>
        ))}
      </ul>
      {showTable && (
        <div className="app-panel hidden overflow-x-auto md:block">
          <table aria-label="Заявки" className="w-full text-left">
            <thead className="border-b border-border bg-panel text-sm text-muted">
              <tr>
                <th scope="col" className="px-5 py-3">Тема</th>
                <th scope="col" className="w-44 py-3">Статус</th>
                {renderAction && <th scope="col" className="w-52 px-5 py-3">Действие</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="px-5">
                    <Link href={ticketHref(ticket)} className="inline-flex min-h-(--support-control-height) items-center gap-2 rounded-sm font-semibold text-foreground wrap-anywhere hover:text-link">
                      <Icon name="chat" className="size-5 shrink-0" />
                      {ticket.subject}
                    </Link>
                  </td>
                  <td className="py-3"><TicketStatus status={ticket.status} /></td>
                  {renderAction && <td className="px-5 py-2">{renderAction(ticket)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
