import React from 'react'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { cn } from '@/lib/utils'

export interface SelectedListItem {
  key: string
  label: React.ReactNode
  /** Secondary line under the label (location, stock, cost). */
  sub?: React.ReactNode
  /** Small tag next to the label. */
  tag?: React.ReactNode
  /** A control that belongs to the item, such as the quantity of a supply. */
  control?: React.ReactNode
  error?: React.ReactNode
  removeLabel: string
  onRemove: () => void
}

/**
 * What a multi-value field has picked, as a list of two columns from sm. A form
 * renders it inside a `FormGridWide`, on its own row under the field, and only
 * once something is picked.
 */
export function SelectedList({
  title,
  items,
  className,
}: {
  title: string
  items: readonly SelectedListItem[]
  className?: string
}) {
  if (items.length === 0) return null
  return (
    <section
      aria-label={title}
      className={cn('overflow-hidden rounded-xl border border-border bg-muted/30', className)}
    >
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-2">
        <span className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {title}
        </span>
        <span className="text-xs font-semibold tabular-nums text-foreground">{items.length}</span>
      </div>
      <ul className="grid grid-cols-1 gap-2 p-2 sm:grid-cols-2">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{item.label}</span>
                  {item.tag}
                </div>
                {item.sub && (
                  <p className="mt-0.5 truncate text-2xs text-muted-foreground">{item.sub}</p>
                )}
              </div>
              {item.control}
              <IconButton
                variant="ghost"
                size="sm"
                aria-label={item.removeLabel}
                onClick={item.onRemove}
                className="shrink-0 text-muted-foreground hover:bg-destructive-100 hover:text-destructive"
              >
                <Icon name="x" size={14} />
              </IconButton>
            </div>
            {item.error && <span className="text-2xs text-destructive">{item.error}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
