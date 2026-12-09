import { requireSession } from '../../../entities/session/api/get-me.server';
import { SessionWorkspace } from '../../../widgets/session-workspace/session-workspace';

export default async function DeskPage() {
  const user = await requireSession('agent');
  return <SessionWorkspace title="Очередь" user={user} />;
}
