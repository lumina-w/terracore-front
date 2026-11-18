import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import React from 'react'
import { cn } from '@/lib/utils'

/**
 * The one button of the app. Pick the variant by the role of the action:
 * - `primary`: the main action of a screen or modal (green, white text and icon).
 * - `secondary`: a second strong action, such as create or import (orange, white text and icon).
 * - `tertiary`: a light action, a link-like button (orange text and icon, no fill).
 * - `outline`: a neutral action next to a primary one, such as Cancelar (white, gray border).
 * - `outline-primary`: an option inside a menu of strong actions (white, green border and text).
 * - `ghost`: a quiet action inside a toolbar or popover (no fill, dark text).
 * - `danger`: a destructive action offered next to others (white, red border and text).
 * - `danger-solid`: the confirm button of a destructive dialog (red, white text).
 * Save, delete and cancel use `SaveButton`, `DeleteButton` and `CancelButton`
 * (`action-buttons.tsx`), built on these variants.
 */
const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none',
    'cursor-pointer transition-[background-color,border-color,color,box-shadow,scale] duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]',
    'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    'disabled:opacity-45 disabled:cursor-not-allowed',
    'active:scale-[0.97] active:translate-y-px',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: 'bg-primary text-white enabled:hover:bg-primary-hover',
        secondary: 'bg-accent text-white enabled:hover:bg-accent-hover',
        tertiary:
          'bg-transparent text-accent enabled:hover:bg-accent-50 enabled:hover:text-accent-700',
        outline: 'bg-white text-foreground border border-border enabled:hover:bg-muted',
        'outline-primary':
          'bg-white text-primary border border-primary enabled:hover:bg-primary-50',
        ghost: 'bg-transparent text-foreground enabled:hover:bg-muted',
        danger:
          'bg-white text-destructive-900 border border-destructive-300 enabled:hover:bg-destructive-100',
        'danger-solid': 'bg-[#b91c1c] text-white enabled:hover:bg-destructive-900',
      },
      size: {
        sm: 'h-8 px-3 text-sm rounded-md',
        md: 'h-10 px-4 text-md rounded-lg max-md:min-h-12',
        lg: 'h-[46px] px-5 text-base rounded-[10px] max-md:min-h-12 max-md:rounded-xl',
        fab: 'h-13 px-5 text-base rounded-[16px] shadow-fab',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonProps = {
  iconLeft?: React.ReactNode
  iconRight?: React.ReactNode
  loading?: boolean
  fullWidth?: boolean
  /** Renders a link with the look of the button (a `mailto:`, a page outside the app). */
  href?: string
} & VariantProps<typeof buttonVariants> &
  React.ButtonHTMLAttributes<HTMLButtonElement>

export function Button({
  variant,
  size,
  iconLeft,
  iconRight,
  loading,
  fullWidth,
  disabled,
  children,
  className,
  type = 'button',
  href,
  ...props
}: ButtonProps) {
  if (href) {
    const external = /^https?:/.test(href)
    return (
      <a
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className={cn(buttonVariants({ variant, size }), fullWidth && 'w-full', className)}
      >
        {iconLeft}
        {children}
        {iconRight}
      </a>
    )
  }
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading}
      className={cn(buttonVariants({ variant, size }), fullWidth && 'w-full', className)}
      {...props}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  )
}
