import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  heading?: 'h1' | 'h2';
  description?: string;
  action?: ReactNode;
};

export function EmptyState({ title, heading: Heading = 'h2', description, action }: EmptyStateProps) {
  return (
    <div className="app-panel grid gap-3 p-5 text-center sm:p-7">
      <Heading className="page-heading">{title}</Heading>
      {description && <p className="text-muted">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
}
