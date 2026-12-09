import { requireSession } from '../../../entities/session/api/get-me.server';
import { SessionWorkspace } from '../../../widgets/session-workspace/session-workspace';
import { TicketDashboard } from '../../../widgets/ticket-list/ticket-dashboard';

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ scope?: string | string[] }> }) {
  const user = await requireSession('agent');
  const scope = (await searchParams).scope === 'mine' ? 'mine' : 'queue';
  return (
    <SessionWorkspace title={scope === 'mine' ? 'Назначенные мне' : 'Очередь'} user={user}>
      <TicketDashboard key={scope} scope={scope} operator />
    </SessionWorkspace>
  );
}
