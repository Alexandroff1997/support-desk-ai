import { requireSession } from '../../../entities/session/api/get-me.server';
import { SessionWorkspace } from '../../../widgets/session-workspace/session-workspace';
import { TicketDashboard } from '../../../widgets/ticket-list/ticket-dashboard';

export default async function TicketsPage() {
  const user = await requireSession('customer', '/tickets');
  return <SessionWorkspace title="Мои заявки" user={user}><TicketDashboard scope="mine" /></SessionWorkspace>;
}
