import React from 'react'
import { cn } from '@/lib/utils'

export type ChipProps = {
  active?: boolean
  count?: number | string
} & React.ButtonHTMLAttributes<HTMLButtonElement>

export function Chip({ active, count, children, className, type = 'button', ...props }: ChipProps) {
  const hasCount = count !== undefined
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-pill text-sm font-medium whitespace-nowrap cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        hasCount ? 'pl-3 pr-1.5' : 'px-3',
        active
          ? 'bg-primary text-white'
          : 'border border-border bg-white text-foreground enabled:hover:bg-muted',
        className,
      )}
      {...props}
    >
      {children}
      {hasCount && (
        <span
          className={cn(
            'flex h-5 items-center rounded-pill px-1.5 text-2xs font-semibold tabular-nums',
            active ? 'bg-white/16 text-white' : 'bg-muted text-muted-foreground',
          )}
        >
          {count}
        </span>
      )}
    </button>
  )
}

/** A group of filter `Chip`s, optionally labelled for assistive technology. */
export function ChipGroup({
  label,
  className,
  children,
}: {
  label?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      className={cn('flex flex-wrap items-center gap-1.5', className)}
    >
      {children}
    </div>
  )
}

/** Visual vertical separator between two groups of filter `Chip`s. */
export function ChipSeparator({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      aria-hidden="true"
      data-chip-sep=""
      className={cn('mx-1 h-5 w-px shrink-0 self-center bg-border-strong select-none', className)}
      {...props}
    />
  )
}
