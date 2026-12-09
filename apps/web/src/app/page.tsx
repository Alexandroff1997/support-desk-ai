import { redirect } from 'next/navigation';
import { getServerSession } from '../entities/session/api/get-me.server';
import { sessionHome } from '../entities/session/model/session-home';
import { demoTicket } from './demo-ticket';
import { DemoWorkspace } from './demo/demo-workspace';

export default async function HomePage() {
  const user = await getServerSession();
  if (user) redirect(sessionHome(user.role));

  return <DemoWorkspace role="customer" ticket={demoTicket} />;
}
