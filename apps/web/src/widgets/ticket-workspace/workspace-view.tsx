'use client';

import { createContext, type ReactNode, useContext, useRef, useState } from 'react';

type View = 'chat' | 'ticket';
const ViewContext = createContext<{ view: View; select: (view: View) => void } | null>(null);

export function WorkspaceView({ children }: { children: ReactNode }) {
  const [view, select] = useState<View>('chat');
  const root = useRef<HTMLDivElement>(null);
  function selectView(nextView: View) {
    select(nextView);
    requestAnimationFrame(() => {
      const selector = nextView === 'chat' ? '.conversation' : '.ticket-details';
      root.current?.querySelector<HTMLElement>(selector)?.focus();
    });
  }
  return (
    <ViewContext.Provider value={{ view, select: selectView }}>
      <div ref={root} className="ticket-workspace" data-view={view}>{children}</div>
    </ViewContext.Provider>
  );
}

export function ViewButton({ view, children, className }: { view: View; children: ReactNode; className?: string }) {
  const context = useContext(ViewContext)!;
  return (
    <button type="button" data-workspace-view={view} className={className} aria-pressed={context.view === view} onClick={() => context.select(view)}>
      {children}
    </button>
  );
}
