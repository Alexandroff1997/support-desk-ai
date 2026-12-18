import type { ComponentProps } from 'react';

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return (
    <input
      {...props}
      className={`w-full rounded-(--support-control-radius) bg-panel px-4 py-3 text-foreground placeholder:text-muted disabled:cursor-not-allowed disabled:bg-panel ${className}`}
    />
  );
}
