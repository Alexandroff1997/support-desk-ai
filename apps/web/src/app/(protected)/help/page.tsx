import { requireSession } from '../../../entities/session/api/get-me.server';
import { HelpHome } from '../../../widgets/help-home/help-home';

export default async function HelpPage() {
  const user = await requireSession('customer', '/help');
  return <HelpHome firstName={user.displayName?.trim().split(/\s+/)[0]} />;
}
