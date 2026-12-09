import type { ComponentProps } from 'react';

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return (
    <input
      {...props}
      className={`min-h-11 w-full rounded-(--support-control-radius) border border-control-border bg-canvas px-4 py-2 text-foreground placeholder:text-muted disabled:cursor-not-allowed disabled:bg-panel ${className}`}
    />
  );
}
