import type { ReactNode } from 'react';

export function SessionWorkspace({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="page-frame app-panel my-5 grid grid-cols-1 gap-5 p-4 sm:p-7">
      <h1 className="page-heading">{title}</h1>
      {children}
    </div>
  );
}
