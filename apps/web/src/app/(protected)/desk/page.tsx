import { requireSession } from '../../../entities/session/api/get-me.server';
import { TicketDashboard } from '../../../widgets/ticket-list/ticket-dashboard';

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ scope?: string | string[] }> }) {
  const scope = (await searchParams).scope === 'mine' ? 'mine' : 'queue';
  const user = await requireSession('agent', scope === 'mine' ? '/desk?scope=mine' : '/desk');
  return <TicketDashboard key={scope} scope={scope} operatorId={user.id} />;
}
