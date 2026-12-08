import { notFound } from 'next/navigation';
import { demoTickets } from '../../../demo-ticket';
import { isDemoRole } from '../../demo-routes';
import { DemoWorkspace } from '../../demo-workspace';

export default async function DemoTicketPage({ params }: { params: Promise<{ role: string; id: string }> }) {
  const { role, id } = await params;
  const ticket = demoTickets.find((item) => item.id === id);
  if (!ticket || !isDemoRole(role)) notFound();

  return <DemoWorkspace role={role} ticket={ticket} />;
}
