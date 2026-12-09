import type { ZodType } from 'zod';
import { ApiError } from './api-error';
import { requestApi, type ApiPath } from './request';

export const sessionExpiredEvent = 'support-desk:session-expired';

type BrowserRequest = {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  notifyOnUnauthorized?: boolean;
};

export async function browserClient<T>(path: ApiPath, schema: ZodType<T>, options: BrowserRequest = {}): Promise<T> {
  try {
    return await requestApi(path, schema, {
      method: options.method,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (error) {
    if (options.notifyOnUnauthorized !== false && error instanceof ApiError && error.status === 401) {
      window.dispatchEvent(new Event(sessionExpiredEvent));
    }
    throw error;
  }
}
