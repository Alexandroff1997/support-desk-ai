import type { ComponentProps } from 'react';

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return (
    <input
      {...props}
      className={`min-h-11 w-full rounded-lg border border-control-border bg-surface px-3 py-2 text-foreground placeholder:text-muted disabled:cursor-not-allowed disabled:bg-canvas ${className}`}
    />
  );
}
