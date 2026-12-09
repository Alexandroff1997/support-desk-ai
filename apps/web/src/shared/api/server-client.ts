import 'server-only';

import { sessionCookieName } from '@support-desk/contracts';
import type { ZodType } from 'zod';
import { requestApi, type ApiPath } from './request';

export function internalApiUrl(path: ApiPath): URL {
  const origin = new URL(process.env.WEB_API_ORIGIN ?? 'http://127.0.0.1:3001');
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.href !== `${origin.origin}/`) {
    throw new Error('WEB_API_ORIGIN must be an HTTP origin');
  }

  const url = new URL(path, origin);
  if (url.origin !== origin.origin || !url.pathname.startsWith('/api/')) throw new Error('Invalid Support API path');
  return url;
}

export function sessionCookieHeader(token: string): string {
  return `${sessionCookieName}=${encodeURIComponent(token)}`;
}

export function serverClient<T>(path: ApiPath, schema: ZodType<T>, token: string): Promise<T> {
  return requestApi(internalApiUrl(path), schema, { headers: { cookie: sessionCookieHeader(token) } });
}
