import { redirect } from 'next/navigation';
import { getServerSession } from '../entities/session/api/get-me.server';
import { sessionHome } from '../entities/session/model/session-home';

export default async function HomePage() {
  const user = await getServerSession();
  redirect(user ? sessionHome(user.role) : '/login');
}
