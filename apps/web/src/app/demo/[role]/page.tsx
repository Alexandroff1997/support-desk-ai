import { notFound } from 'next/navigation';
import { TicketList } from '../../../widgets/ticket-list/ticket-list';
import { demoTickets } from '../../demo-ticket';
import { demoListLabel, demoTicketHref, isDemoRole } from '../demo-routes';

export default async function DemoListPage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!isDemoRole(role)) notFound();

  return (
    <div className="content-container max-w-4xl py-6 sm:py-10">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{demoListLabel(role)}</h1>
      <TicketList tickets={demoTickets} showTable={role === 'operator'} ticketHref={(ticket) => demoTicketHref(role, ticket.id)} />
    </div>
  );
}
