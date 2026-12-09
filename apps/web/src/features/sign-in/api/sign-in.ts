import { loginResponseSchema, type LoginRequest } from '@support-desk/contracts';
import { loginPath } from '../../../entities/session/api/endpoints';
import { getMe } from '../../../entities/session/api/get-me';
import { browserClient } from '../../../shared/api/browser-client';

export async function signIn(credentials: LoginRequest) {
  await browserClient(loginPath, loginResponseSchema, {
    method: 'POST',
    body: credentials,
    notifyOnUnauthorized: false,
  });

  return getMe(undefined, false);
}
