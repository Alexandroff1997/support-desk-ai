import type { ComponentProps } from 'react';

const variants = {
  primary: 'border-transparent bg-action text-on-action hover:bg-action-hover',
  secondary: 'border-control-border bg-surface text-foreground hover:bg-selection',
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
      className={`app-action cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}
