import React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export type NativeSelectProps = {
  size?: 'sm' | 'md'
  invalid?: boolean
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'>

/** Native select dressed like `Input`: 40px (48px on mobile), 10px radius, chevron on the right. */
export function NativeSelect({
  size = 'md',
  invalid,
  className,
  children,
  ...props
}: NativeSelectProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={cn(
          'w-full cursor-pointer appearance-none rounded-lg border border-border bg-white pl-3 pr-9 text-md text-foreground',
          'transition-[border-color,box-shadow] duration-[120ms]',
          'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
          'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
          size === 'sm' ? 'h-9 text-sm' : 'h-10 max-md:h-12 max-md:rounded-xl max-md:text-base',
          invalid &&
            'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={14}
        strokeWidth={1.75}
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}
