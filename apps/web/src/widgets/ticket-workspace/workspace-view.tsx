'use client';

import { createContext, type ReactNode, useContext, useState } from 'react';

type View = 'chat' | 'ticket';
const ViewContext = createContext<{ view: View; select: (view: View) => void } | null>(null);

export function WorkspaceView({ children }: { children: ReactNode }) {
  const [view, select] = useState<View>('chat');
  return (
    <ViewContext.Provider value={{ view, select }}>
      <div className="ticket-workspace" data-view={view}>{children}</div>
    </ViewContext.Provider>
  );
}

export function ViewButton({ view, children, className }: { view: View; children: ReactNode; className?: string }) {
  const context = useContext(ViewContext)!;
  return (
    <button type="button" className={className} aria-pressed={context.view === view} onClick={() => context.select(view)}>
      {children}
    </button>
  );
}
