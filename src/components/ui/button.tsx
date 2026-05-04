import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import React from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none',
    'cursor-pointer transition-[background-color,border-color,color,box-shadow,scale] duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    'disabled:opacity-45 disabled:cursor-not-allowed',
    'active:scale-[0.97] active:translate-y-px',
    'enabled:hover:scale-[1.02]',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:   'bg-primary text-white enabled:hover:bg-primary-hover',
        secondary: 'bg-white text-foreground border border-border enabled:hover:bg-muted',
        accent:    'bg-accent text-white enabled:hover:bg-accent-hover',
        ghost:     'bg-transparent text-foreground enabled:hover:bg-muted',
        danger:    'bg-white text-destructive-900 border border-destructive-300 enabled:hover:bg-destructive-100',
      },
      size: {
        sm: 'h-7 px-[10px] text-xs rounded-sm',
        md: 'h-9 px-[14px] text-sm rounded-sm',
        lg: 'h-11 px-[18px] text-md rounded-md',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = {
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  loading?: boolean;
  fullWidth?: boolean;
} & VariantProps<typeof buttonVariants>
  & React.ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({
  variant, size, iconLeft, iconRight, loading,
  fullWidth, disabled, children, className, type = 'button', ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={cn(buttonVariants({ variant, size }), fullWidth && 'w-full', className)}
      {...props}
    >
      {loading
        ? <Loader2 size={14} className="animate-spin" />
        : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  );
}
