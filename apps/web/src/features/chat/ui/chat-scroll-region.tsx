'use client';

import { type ReactNode, useLayoutEffect, useRef } from 'react';

export function ChatScrollRegion({ children, firstId, lastId, header, composer }: {
  children: ReactNode;
  header?: ReactNode;
  composer?: ReactNode;
  firstId?: string;
  lastId?: string;
}) {
  const region = useRef<HTMLDivElement>(null);
  const headerLayer = useRef<HTMLDivElement>(null);
  const composerLayer = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const measured = useRef({ width: 0, height: 0 });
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
    const conversation = element.parentElement!;
    let headerHeight = 0;

    function updateLayout() {
      // Size the header against the actual reply panel before measuring the history insets.
      const height = `${composerLayer.current?.getBoundingClientRect().height ?? 0}px`;
      if (conversation.style.getPropertyValue('--composer-overlay-height') !== height) {
        conversation.style.setProperty('--composer-overlay-height', height);
      }
      const nextHeaderHeight = headerLayer.current?.getBoundingClientRect().height ?? 0;
      const headerChange = nextHeaderHeight - headerHeight;
      const scrollTop = element.scrollTop;
      if (headerChange) {
        headerHeight = nextHeaderHeight;
        element.style.setProperty('--chat-header-height', `${headerHeight}px`);
      }
      measured.current = { width: element.clientWidth, height: element.clientHeight };
      if (measured.current.height && follow.current) {
        element.scrollTop = element.scrollHeight;
      } else if (headerChange && scrollTop > 0) {
        element.scrollTop = scrollTop + headerChange;
      }
      const first = element.querySelector<HTMLElement>('[data-message-id]');
      if (first && anchor.current) anchor.current.top = first.offsetTop;
    }
    updateLayout();
    // Applying the composer inset can resize the observed header. Write outside the delivery cycle.
    let frame: number | undefined;
    const observer = new ResizeObserver(() => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        updateLayout();
      });
    });
    observer.observe(element, { box: 'border-box' });
    if (headerLayer.current) observer.observe(headerLayer.current);
    if (composerLayer.current) observer.observe(composerLayer.current);
    return () => {
      observer.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="conversation workspace-pattern" tabIndex={-1}>
      {header && <div ref={headerLayer} className="chat-header-layer">{header}</div>}
      <div ref={region} id="ticket-history" role="region" aria-label="История переписки" tabIndex={0} className="chat-history"
        onScroll={({ currentTarget }) => {
          // A queued scroll can run after reflow but before ResizeObserver adjusts the insets.
          const { width, height } = measured.current;
          if (!height || currentTarget.clientHeight !== height || currentTarget.clientWidth !== width) return;
          follow.current = currentTarget.scrollHeight - currentTarget.scrollTop - height < 40;
        }}
      >
        {children}
      </div>
      {composer && <div ref={composerLayer} className="chat-composer-layer">{composer}</div>}
    </div>
  );
}
