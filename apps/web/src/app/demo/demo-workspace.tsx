import type { Ticket } from '@support-desk/contracts';
import { TicketList } from '../../widgets/ticket-list/ticket-list';
import { TicketWorkspace } from '../../widgets/ticket-workspace/ticket-workspace';
import { demoAgentId, demoDraft, demoMessages, demoTickets } from '../demo-ticket';
import { demoListHref, demoListLabel, demoTicketHref, type DemoRole } from './demo-routes';

function DemoDraft({ ticketId }: { ticketId: Ticket['id'] }) {
  if (ticketId !== demoDraft.ticketId) {
    return <p className="text-muted">Черновика пока нет</p>;
  }

  return (
    <div className="rounded-xl border border-border bg-canvas p-4">
      <p className="mb-2 text-sm font-semibold text-action">Демонстрационный черновик</p>
      <p className="leading-relaxed wrap-anywhere">{demoDraft.text}</p>
    </div>
  );
}

export function DemoWorkspace({ role, ticket }: { role: DemoRole; ticket: Ticket }) {
  const operator = role === 'operator';
  const alternateRole = operator ? 'customer' : 'operator';

  return (
    <TicketWorkspace
      ticket={ticket}
      messages={demoMessages.filter((message) => message.ticketId === ticket.id)}
      viewerId={operator ? demoAgentId : ticket.customerId}
      ticketList={(
        <TicketList
          tickets={demoTickets}
          activeTicketId={ticket.id}
          ticketHref={(item) => demoTicketHref(role, item.id)}
        />
      )}
      listLink={{ href: demoListHref(role), label: demoListLabel(role) }}
      roleLink={{ href: demoTicketHref(alternateRole, ticket.id), label: operator ? 'Режим клиента' : 'Режим оператора' }}
      assistant={operator ? <DemoDraft ticketId={ticket.id} /> : undefined}
    />
  );
}
