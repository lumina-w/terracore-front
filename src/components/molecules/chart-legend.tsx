import type { ReactNode } from 'react'
import { Swatch } from '@/components/ui/swatch'
import { cn } from '@/lib/utils'

export interface ChartLegendItem {
  key: string
  label: ReactNode
  /** The series colour, the same one the chart draws it in. */
  color: string
  /** The figure beside the label (list layout). */
  value?: ReactNode
  /** Its share of the total, right-aligned after the value (list layout). */
  share?: ReactNode
  /** Clicking the entry: opens a list (`selectRole="link"`) or toggles the series. */
  onSelect?: () => void
  /** Accessible name of the entry when it is clickable. */
  selectLabel?: string
}

/**
 * The legend of every chart: one entry per series with its colour. `activeKey`
 * fades the other entries, the same way the chart fades the other series; with
 * `onActiveChange` hovering an entry sets it. `row` is the centred line under a
 * line or bar chart, `list` the column of figures beside a donut.
 */
export function ChartLegend({
  items,
  layout = 'row',
  activeKey = null,
  onActiveChange,
  selectRole = 'button',
  children,
  className,
}: {
  items: ChartLegendItem[]
  layout?: 'row' | 'list'
  activeKey?: string | null
  onActiveChange?: (key: string | null) => void
  selectRole?: 'button' | 'link'
  /** Trailing content of the row, such as a button that clears the selection. */
  children?: ReactNode
  className?: string
}) {
  const list = layout === 'list'
  return (
    <div
      className={cn(
        list
          ? 'flex min-w-0 flex-1 flex-col gap-3'
          : 'flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5',
        className,
      )}
    >
      {items.map((item) => {
        const dimmed = activeKey !== null && activeKey !== item.key
        const body = (
          <>
            <Swatch color={item.color} className={list ? 'mt-1 shrink-0' : 'shrink-0'} />
            <span
              className={cn(
                list
                  ? 'min-w-0 flex-1 break-words text-left leading-snug'
                  : 'text-xs text-muted-foreground break-words',
              )}
            >
              {item.label}
            </span>
            {item.value !== undefined && (
              <span className="shrink-0 font-semibold tabular-nums">{item.value}</span>
            )}
            {item.share !== undefined && (
              <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {item.share}
              </span>
            )}
          </>
        )
        const look = cn(
          'flex transition-opacity duration-180',
          list ? 'items-start gap-2.5 rounded-md text-sm text-foreground' : 'items-center gap-1.5',
          dimmed && 'opacity-35',
        )
        const hover = onActiveChange
          ? {
              onMouseEnter: () => onActiveChange(item.key),
              onMouseLeave: () => onActiveChange(null),
            }
          : {}
        return item.onSelect ? (
          <button
            key={item.key}
            type="button"
            role={selectRole === 'link' ? 'link' : undefined}
            aria-label={item.selectLabel}
            aria-pressed={selectRole === 'button' ? activeKey === item.key : undefined}
            onClick={item.onSelect}
            className={cn(look, 'cursor-pointer select-none', list && 'hover:bg-muted/60')}
            {...hover}
          >
            {body}
          </button>
        ) : (
          <div key={item.key} className={look} {...hover}>
            {body}
          </div>
        )
      })}
      {children}
    </div>
  )
}
