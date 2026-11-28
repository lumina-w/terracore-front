import React from 'react'
import { Icon } from '@/components/ui/icon'
import { Popover, PopoverOption } from '@/components/ui/popover'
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
            active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
          )}
        >
          {count}
        </span>
      )}
    </button>
  )
}

/**
 * A filter dropdown. The API deliberately keeps the former `ChipGroup` shape,
 * so list modules share one compact filter control instead of each rendering a
 * long row of options. `label` is the header of the column it filters (the one
 * drawn as a chip in that view), and the list opens on `all` (Todos).
 */
export function ChipGroup({
  label,
  all,
  className,
  children,
}: {
  label: string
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
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const options = React.Children.toArray(children).filter(
    (child): child is React.ReactElement<ChipProps> => React.isValidElement<ChipProps>(child),
  )
  const selectedCount = options.filter((option) => option.props.active).length

  return (
    <div className={cn('relative inline-flex', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex min-h-8 items-center gap-2 rounded-pill border border-border bg-white px-3 py-1 text-sm leading-snug font-medium text-foreground cursor-pointer',
          'enabled:hover:bg-muted focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <Icon name="filter" size={14} />
        {label}
        {selectedCount > 0 && (
          <span className="rounded-pill bg-primary px-1.5 text-2xs font-semibold text-white">
            {selectedCount}
          </span>
        )}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      <Popover
        open={open}
        anchor={triggerRef}
        onClose={() => setOpen(false)}
        minWidth={220}
        role="listbox"
        ariaLabel={label}
      >
        <PopoverOption selected={all.active} sub={all.count} onSelect={all.onClick}>
          {all.label ?? 'Todos'}
        </PopoverOption>
        {options.map((option, index) => (
          <PopoverOption
            key={option.key ?? index}
            selected={option.props.active}
            sub={option.props.count}
            onSelect={() => option.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>)}
          >
            {option.props.children}
          </PopoverOption>
        ))}
      </Popover>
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
