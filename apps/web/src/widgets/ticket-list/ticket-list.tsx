import type { Ticket } from '@support-desk/contracts';
import Link from 'next/link';
import { Icon } from '../../shared/ui/icon';
import { TicketStatus } from '../../entities/ticket/ui/ticket-status';

type TicketListProps = {
  tickets: readonly Ticket[];
  ticketHref: (ticket: Ticket) => string;
  activeTicketId?: Ticket['id'];
  showTable?: boolean;
};

export function TicketList({ tickets, ticketHref, activeTicketId, showTable = false }: TicketListProps) {
  if (activeTicketId) {
    return (
      <ul aria-label="Недавние диалоги" className="recent-tickets">
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <Link href={ticketHref(ticket)} aria-current={ticket.id === activeTicketId ? 'page' : undefined}>
              <Icon name="chat" /><span>{ticket.subject}</span>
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
          <li key={ticket.id} className="min-w-0">
            <Link
              href={ticketHref(ticket)}
              className="app-panel flex min-h-11 items-center gap-3 p-4 hover:bg-panel sm:px-5"
            >
              <Icon name="chat" className="size-6 shrink-0 text-muted" />
              <span className="grid min-w-0 flex-1 justify-items-start gap-2">
                <span className="font-semibold wrap-anywhere">{ticket.subject}</span>
                <TicketStatus status={ticket.status} />
              </span>
            </Link>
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
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="px-5">
                    <Link href={ticketHref(ticket)} className="inline-flex min-h-11 items-center gap-2 rounded-sm font-semibold text-action underline underline-offset-4 wrap-anywhere hover:text-action-hover">
                      <Icon name="chat" className="size-5 shrink-0" />
                      {ticket.subject}
                    </Link>
                  </td>
                  <td className="py-3"><TicketStatus status={ticket.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
