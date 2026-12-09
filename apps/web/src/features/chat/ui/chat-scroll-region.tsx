'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

export function ChatScrollRegion({ children, firstId, lastId }: {
  children: ReactNode;
  firstId?: string;
  lastId?: string;
}) {
  const region = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const anchor = useRef<{ id: string; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = region.current!;
    if (follow.current) {
      element.scrollTop = element.scrollHeight;
    } else if (anchor.current) {
      const previous = element.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(anchor.current.id)}"]`);
      if (previous) element.scrollTop += previous.offsetTop - anchor.current.top;
    }
    const first = element.querySelector<HTMLElement>('[data-message-id]');
    anchor.current = first && firstId ? { id: firstId, top: first.offsetTop } : null;
  }, [firstId, lastId]);

  useLayoutEffect(() => {
    const element = region.current!;
    const observer = new ResizeObserver(() => {
      if (element.clientHeight && follow.current) element.scrollTop = element.scrollHeight;
      const first = element.querySelector<HTMLElement>('[data-message-id]');
      if (first && anchor.current) anchor.current.top = first.offsetTop;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={region} role="region" aria-label="История переписки" tabIndex={0} className="chat-history"
      onScroll={({ currentTarget }) => {
        if (currentTarget.clientHeight) {
          follow.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 40;
        }
      }}
    >
      {children}
    </div>
  );
}
