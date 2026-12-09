'use client';

import { sessionHome } from '../../../entities/session/model/session-home';
import { LoginForm } from './login-form';

export function SessionLoginForm() {
  return <LoginForm onSignedIn={(user) => window.location.replace(sessionHome(user.role))} />;
}
