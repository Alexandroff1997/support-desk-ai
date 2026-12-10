import type { ReactNode } from 'react';
import { getServerSession } from '../../entities/session/api/get-me.server';
import { SessionBoundary } from '../../entities/session/model/session-boundary';

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await getServerSession();
  return user ? <SessionBoundary key={user.id} userId={user.id}>{children}</SessionBoundary> : children;
}
