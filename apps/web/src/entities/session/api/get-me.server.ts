import 'server-only';

import { meResponseSchema, sessionCookieName, type User } from '@support-desk/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from '../../../shared/api/api-error';
import { serverClient } from '../../../shared/api/server-client';
import { sessionHome } from '../model/session-home';
import { mePath } from './endpoints';

export const getServerSession = cache(async () => {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token) return null;

  try {
    const { user } = await serverClient(mePath, meResponseSchema, token);
    return user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export async function requireSession(role?: User['role'], returnTo?: string): Promise<User> {
  const user = await getServerSession();
  if (!user) redirect(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login');
  if (role && user.role !== role) redirect(sessionHome(user.role));
  return user;
}
