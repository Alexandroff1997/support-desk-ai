import type { ComponentProps } from 'react';

const variants = {
  primary: 'border-transparent bg-action text-on-action hover:bg-action-hover',
  secondary: 'border-control-border bg-surface text-foreground hover:bg-canvas',
};

type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants;
};

export function Button({
  type = 'button',
  variant = 'primary',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg border px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}
