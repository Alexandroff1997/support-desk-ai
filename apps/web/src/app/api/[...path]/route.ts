import { sessionCookieName } from '@support-desk/contracts';
import type { NextRequest } from 'next/server';
import { loginPath, logoutPath, mePath } from '../../../entities/session/api/endpoints';
import { apiRequestSignal } from '../../../shared/api/request';
import { internalApiUrl, sessionCookieHeader } from '../../../shared/api/server-client';

async function forwardSessionRequest(request: NextRequest): Promise<Response> {
  const pathname = request.nextUrl.pathname;
  const isLogin = request.method === 'POST' && pathname === loginPath;
  const isLogout = request.method === 'POST' && pathname === logoutPath;
  if (!(isLogin || isLogout || (request.method === 'GET' && pathname === mePath))) {
    return Response.json({ code: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
  }

  const headers = new Headers();
  for (const name of ['origin', 'sec-fetch-site', 'content-type']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const session = request.cookies.get(sessionCookieName)?.value;
  if (session && !isLogin) headers.set('cookie', sessionCookieHeader(session));

  const signal = apiRequestSignal(request.signal);
  const body = isLogin ? request.body : null;
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    body,
    duplex: body ? 'half' : undefined,
    signal,
    cache: 'no-store',
    redirect: 'error',
  };

  try {
    const upstream = await fetch(internalApiUrl(pathname), init);
    const responseHeaders = new Headers({ 'cache-control': 'no-store' });
    for (const name of ['content-type', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }

    if (isLogin || isLogout) {
      for (const cookie of upstream.headers.getSetCookie()) {
        if (cookie.startsWith(`${sessionCookieName}=`)) responseHeaders.append('set-cookie', cookie);
      }
    }

    const responseBody = upstream.status === 204 ? null : await upstream.arrayBuffer();
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json(
      { code: 'SERVICE_UNAVAILABLE', message: 'Support API is unavailable' },
      { status: signal.aborted ? 504 : 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}

export { forwardSessionRequest as GET, forwardSessionRequest as POST };
