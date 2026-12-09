import type { Ticket } from '@support-desk/contracts';
import { cookies } from 'next/headers';
import { parseTheme, themeCookieName } from '../../features/theme/model/theme-cookie';
import { TicketList } from '../../widgets/ticket-list/ticket-list';
import { TicketWorkspace } from '../../widgets/ticket-workspace/ticket-workspace';
import { demoDeliveryLabel, demoDraft, demoMessages, demoOrder, demoTickets } from '../demo-ticket';
import { demoListHref, demoListLabel, demoTicketHref, type DemoRole } from './demo-routes';

export async function DemoWorkspace({ role, ticket }: { role: DemoRole; ticket: Ticket }) {
  const theme = parseTheme((await cookies()).get(themeCookieName)?.value);
  const operator = role === 'operator';
  const alternateRole = operator ? 'customer' : 'operator';
  const draft = demoDraft.ticketId === ticket.id ? {
    text: demoDraft.text,
    source: demoDraft.citations?.map((citation) => citation.title).join(', '),
  } : null;

  return (
    <TicketWorkspace
      key={`${role}-${ticket.id}`}
      ticket={ticket}
      theme={theme}
      orderDetails={ticket.orderNumber === demoOrder.number ? [demoOrder.statusLabel, demoDeliveryLabel] : []}
      messages={demoMessages.filter((message) => message.ticketId === ticket.id)}
      ticketList={(
        <TicketList
          tickets={demoTickets}
          activeTicketId={ticket.id}
          ticketHref={(item) => demoTicketHref(role, item.id)}
        />
      )}
      listLink={{ href: demoListHref(role), label: demoListLabel(role) }}
      roleLink={{ href: demoTicketHref(alternateRole, ticket.id), label: operator ? 'Режим клиента' : 'Режим оператора' }}
      draft={operator ? draft : undefined}
    />
  );
}
