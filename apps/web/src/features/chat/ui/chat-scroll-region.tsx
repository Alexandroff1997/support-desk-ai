'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

export function ChatScrollRegion({ children, firstId, lastId, composer }: {
  children: ReactNode;
  composer?: ReactNode;
  firstId?: string;
  lastId?: string;
}) {
  const region = useRef<HTMLDivElement>(null);
  const composerLayer = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const anchor = useRef<{ id: string; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = region.current!;
    const previous = anchor.current;
    const previousFirst = previous && element.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(previous.id)}"]`);
    if (previousFirst && previous.id !== firstId) {
      element.scrollTop += previousFirst.offsetTop - previous.top;
    } else if (follow.current) {
      element.scrollTop = element.scrollHeight;
    } else if (previousFirst) {
      element.scrollTop += previousFirst.offsetTop - previous.top;
    }
    const first = element.querySelector<HTMLElement>('[data-message-id]');
    anchor.current = first && firstId ? { id: firstId, top: first.offsetTop } : null;
  }, [children, firstId, lastId]);

  useLayoutEffect(() => {
    const element = region.current!;
    function updateLayout() {
      const height = `${composerLayer.current?.getBoundingClientRect().height ?? 0}px`;
      if (element.style.getPropertyValue('--composer-overlay-height') !== height) {
        element.style.setProperty('--composer-overlay-height', height);
      }
      if (element.clientHeight && follow.current) element.scrollTop = element.scrollHeight;
      const first = element.querySelector<HTMLElement>('[data-message-id]');
      if (first && anchor.current) anchor.current.top = first.offsetTop;
    }
    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(element);
    if (composerLayer.current) observer.observe(composerLayer.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="conversation workspace-pattern" tabIndex={-1}>
      <div ref={region} role="region" aria-label="История переписки" tabIndex={0} className="chat-history"
        onScroll={({ currentTarget }) => {
          if (currentTarget.clientHeight) {
            follow.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 40;
          }
        }}
      >
        {children}
      </div>
      {composer && <div ref={composerLayer} className="chat-composer-layer">{composer}</div>}
    </div>
  );
}
