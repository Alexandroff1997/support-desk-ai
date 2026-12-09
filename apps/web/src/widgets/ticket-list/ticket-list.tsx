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
      <ul role="list" className={`grid gap-2 ${showTable ? 'md:hidden' : ''}`}>
        {tickets.map((ticket) => (
          <li key={ticket.id} className="min-w-0">
            <Link
              href={ticketHref(ticket)}
              aria-current={ticket.id === activeTicketId ? 'page' : undefined}
              className="grid min-h-11 justify-items-start gap-2 rounded-xl border border-border bg-surface px-3 py-3 hover:bg-canvas aria-[current=page]:border-action aria-[current=page]:bg-canvas"
            >
              <span className="font-semibold wrap-anywhere">{ticket.subject}</span>
              <TicketStatus status={ticket.status} />
            </Link>
          </li>
        ))}
      </ul>
      {showTable && (
        <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface px-4 md:block">
          <table aria-label="Заявки" className="w-full text-left">
            <thead className="border-b border-border text-sm text-muted">
              <tr>
                <th scope="col" className="py-3 pr-4">Тема</th>
                <th scope="col" className="w-44 py-3">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="pr-4">
                    <Link href={ticketHref(ticket)} className="inline-flex min-h-11 items-center rounded-sm font-semibold text-action underline underline-offset-4 wrap-anywhere hover:text-action-hover">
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
