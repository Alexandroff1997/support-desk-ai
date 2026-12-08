import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  titleClassName?: string;
  description?: string;
  action?: ReactNode;
};

export function EmptyState({ title, titleClassName = 'text-foreground', description, action }: EmptyStateProps) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-canvas p-6 text-center sm:p-10">
      <h2 className={`font-semibold ${titleClassName}`}>{title}</h2>
      {description && <p className="mt-2 text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
