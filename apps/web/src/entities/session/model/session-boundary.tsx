'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { sessionExpiredEvent } from '../../../shared/api/browser-client';
import { getMe } from '../api/get-me';
import { SocketProvider } from './socket-provider';
import { safeReturnTo } from './safe-return-to';

export function SessionBoundary({ userId, children }: { userId: string; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    function revalidate() {
      if (pending) return;
      pending = true;
      void getMe(controller.signal).then((user) => {
        if (user.id === userId) return;
        queryClient.clear();
        window.location.reload();
      }).catch(() => {
        // The browser client reports a 401. Transient failures can retry on focus.
      }).finally(() => { pending = false; });
    }

    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) revalidate();
    }

    function expire() {
      queryClient.clear();
      const returnTo = safeReturnTo(`${window.location.pathname}${window.location.search}`);
      const params = new URLSearchParams({ reason: 'expired' });
      if (returnTo) params.set('returnTo', returnTo);
      window.location.replace(`/login?${params.toString()}`);
    }

    window.addEventListener(sessionExpiredEvent, expire);
    window.addEventListener('focus', revalidate);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener(sessionExpiredEvent, expire);
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('pageshow', onPageShow);
      controller.abort();
    };
  }, [queryClient, userId]);

  return <QueryClientProvider client={queryClient}><SocketProvider>{children}</SocketProvider></QueryClientProvider>;
}
