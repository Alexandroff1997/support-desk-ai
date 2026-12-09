import { requireSession } from '../../../entities/session/api/get-me.server';
import { SessionWorkspace } from '../../../widgets/session-workspace/session-workspace';

export default async function TicketsPage() {
  const user = await requireSession('customer');
  return <SessionWorkspace title="Мои заявки" user={user} />;
}
