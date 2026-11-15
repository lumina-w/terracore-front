import React, { type ReactNode } from 'react'
import { CustomSelect } from '@/components/shared/form-fields'
import type { SelectOption } from '@/components/shared/form-fields'
import { cn } from '@/lib/utils'

export interface ChartFilterSelect {
  ariaLabel: string
  value: string
  options: readonly (string | SelectOption)[]
  onChange: (value: string) => void
  searchPlaceholder: string
}

/** One labelled set of filter chips inside a {@link ChartFilterBar}. */
export function ChartChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {children}
    </div>
  )
}

/**
 * Filter row of a chart card: the chip groups (separated visually by `|`) and the
 * searchable dropdown share one line. When `tabs` are provided, they render in a
 * centered row above the filters and chips.
 */
export function ChartFilterBar({
  tabs,
  children,
  select,
  className,
}: {
  tabs?: ReactNode
  children: ReactNode
  /** The searchable dropdown at the end of the row; left out when the chart has none. */
  select?: ChartFilterSelect
  className?: string
}) {
  const groups = React.Children.toArray(children).filter(Boolean)
  return (
    <div className="flex flex-col gap-2.5">
      {tabs && <div className="flex justify-center px-4 pt-3 md:px-6">{tabs}</div>}
      <div
        className={cn('flex flex-wrap items-center gap-2 px-4 md:px-6', !tabs && 'pt-3', className)}
      >
        {groups.map((group, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && (
              <span
                aria-hidden="true"
                data-chart-group-sep=""
                className="px-1 text-muted-foreground"
              >
                |
              </span>
            )}
            {group}
          </React.Fragment>
        ))}
        {select && (
          <div className="ml-auto max-w-56 min-w-28 flex-1 basis-28">
            <CustomSelect
              value={select.value}
              options={select.options}
              onChange={select.onChange}
              ariaLabel={select.ariaLabel}
              searchable
              searchPlaceholder={select.searchPlaceholder}
              size="sm"
            />
          </div>
        )}
      </div>
    </div>
  )
}
