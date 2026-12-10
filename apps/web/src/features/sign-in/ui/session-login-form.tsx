'use client';

import { sessionLoginDestination } from '../../../entities/session/model/safe-return-to';
import { LoginForm } from './login-form';

export function SessionLoginForm({ returnTo }: { returnTo?: string }) {
  return <LoginForm onSignedIn={(user) => window.location.replace(sessionLoginDestination(returnTo, user.role))} />;
}
