import React from 'react'
import { cn } from '@/lib/utils'

export type ChipProps = {
  active?: boolean
  count?: number | string
} & React.ButtonHTMLAttributes<HTMLButtonElement>

export function Chip({
  active,
  count,
  children,
  className,
  type = 'button',
  ...props
}: ChipProps) {
  const hasCount = count !== undefined
  return (
    <button
      type={type}
      aria-pressed={active}
      className={cn(
        'inline-flex min-h-8 items-center gap-2 rounded-pill py-1 text-left text-sm leading-snug font-medium whitespace-normal cursor-pointer',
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
            'flex h-5 shrink-0 items-center rounded-pill px-1.5 text-2xs font-semibold tabular-nums',
            active
              ? 'bg-white/20 text-white'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {count}
        </span>
      )}
    </button>
  )
}

/** A group of filter `Chip`s with a mandatory leading "Todos" chip. */
export function ChipGroup({
  label,
  all,
  className,
  children,
}: {
  label?: string
  all: {
    active: boolean
    count?: number | string
    onClick: () => void
    label?: string
    className?: string
  }
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      role={label ? 'group' : undefined}
      aria-label={label}
      className={cn('flex flex-wrap items-center gap-1.5', className)}
    >
      <Chip
        active={all.active}
        count={all.count}
        onClick={all.onClick}
        className={cn('shrink-0 max-md:h-9', all.className)}
      >
        {all.label ?? 'Todos'}
      </Chip>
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
