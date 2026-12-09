import type { ReactNode } from 'react';
import { requireSession } from '../../entities/session/api/get-me.server';
import { SessionBoundary } from '../../entities/session/model/session-boundary';

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await requireSession();
  return <SessionBoundary key={user.id} userId={user.id}>{children}</SessionBoundary>;
}
