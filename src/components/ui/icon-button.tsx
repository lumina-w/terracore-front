import { cva, type VariantProps } from 'class-variance-authority'
import React from 'react'
import { cn } from '@/lib/utils'

// eslint-disable-next-line react-refresh/only-export-components
export const iconButtonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center cursor-pointer',
    'transition-colors duration-[120ms] ease-standard',
    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    'disabled:opacity-45 disabled:cursor-not-allowed',
  ].join(' '),
  {
    variants: {
      variant: {
        subtle: 'bg-muted text-foreground enabled:hover:bg-primary-100',
        ghost:
          'bg-transparent text-muted-foreground enabled:hover:bg-muted enabled:hover:text-foreground',
        // Same box as `Button variant="outline"`, for an icon alone among bordered buttons.
        outline: 'bg-white text-foreground border border-border enabled:hover:bg-muted',
        // An icon over the dark green of the sidebar.
        inverse:
          'bg-transparent text-white/60 enabled:hover:bg-white/[.06] enabled:hover:text-white',
      },
      size: {
        sm: 'size-8 rounded-md',
        md: 'size-9 rounded-[9px]',
        lg: 'size-[38px] rounded-lg',
      },
    },
    defaultVariants: { variant: 'subtle', size: 'md' },
  },
)

export type IconButtonProps = {
  'aria-label': string
} & VariantProps<typeof iconButtonVariants> &
  React.ButtonHTMLAttributes<HTMLButtonElement>

export function IconButton({
  variant,
  size,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={cn(iconButtonVariants({ variant, size }), className)}
      {...props}
    />
  )
}
