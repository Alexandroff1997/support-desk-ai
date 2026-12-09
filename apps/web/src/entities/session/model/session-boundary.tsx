'use client';

import { type ReactNode, useEffect } from 'react';
import { sessionExpiredEvent } from '../../../shared/api/browser-client';
import { getMe } from '../api/get-me';

export function SessionBoundary({ children }: { children: ReactNode }) {
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    function revalidate() {
      if (pending) return;
      pending = true;
      void getMe(controller.signal).catch(() => {
        // The browser client reports a 401. Transient failures can retry on focus.
      }).finally(() => { pending = false; });
    }

    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) revalidate();
    }

    function expire() {
      window.location.replace('/login?reason=expired');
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
  }, []);

  return children;
}
