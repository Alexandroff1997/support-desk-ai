import { meResponseSchema } from '@support-desk/contracts';
import { browserClient } from '../../../shared/api/browser-client';
import { mePath } from './endpoints';

export async function getMe(signal?: AbortSignal, notifyOnUnauthorized = true) {
  const { user } = await browserClient(mePath, meResponseSchema, { signal, notifyOnUnauthorized });
  return user;
}
