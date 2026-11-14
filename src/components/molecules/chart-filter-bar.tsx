import type { ReactNode } from 'react'
import { CustomSelect } from '@/components/shared/form-fields'
import { cn } from '@/lib/utils'

export interface ChartFilterSelect {
  ariaLabel: string
  value: string
  options: string[]
  onChange: (value: string) => void
  searchPlaceholder: string
}

/** One labelled set of filter chips inside a {@link ChartFilterBar}. */
export function ChartChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {children}
    </div>
  )
}

/**
 * Filter row of a chart card: the chip groups and the searchable
 * dropdown share one line. The dropdown shrinks before it wraps, so a narrow
 * card still fits it next to the chips.
 */
export function ChartFilterBar({
  children,
  select,
  className,
}: {
  children: ReactNode
  /** The searchable dropdown at the end of the row; left out when the chart has none. */
  select?: ChartFilterSelect
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5 px-4 pt-3 md:px-6', className)}>
      {children}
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
  )
}
