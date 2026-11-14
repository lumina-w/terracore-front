import React, { useState } from 'react'
import { Collapse } from '@/components/molecules/collapse'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { cn } from '@/lib/utils'

/**
 * The row of KPI cards on top of a module: a "Colapsar resumen" / "Ver resumen" toggle and
 * the cards. Each card gets the `open` state so it can hide its detail with `Collapse`
 * while its figure stays visible, the same as the Animales summary.
 */
export function SummaryCards({
  children,
  columns = 4,
  tiles,
  open: openProp,
  onOpenChange,
  className,
}: {
  children: (open: boolean) => React.ReactNode
  columns?: 2 | 3 | 4
  /** Compact tiles shown instead of the cards below md, one figure each. */
  tiles?: SummaryTileProps[]
  /** Controlled state, for cards outside the row that fold with it (the Panel's Sedes and Usuarios). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
}) {
  // Closed by default, like every collapsible card: the figures show, the detail waits.
  const [ownOpen, setOwnOpen] = useState(false)
  const open = openProp ?? ownOpen
  const setOpen = (next: (o: boolean) => boolean) => {
    const value = next(open)
    setOwnOpen(value)
    onOpenChange?.(value)
  }
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {tiles && (
        <div
          className={cn('grid gap-2 md:hidden', tiles.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}
        >
          {tiles.map((t) => (
            <SummaryTile key={t.label} {...t} />
          ))}
        </div>
      )}
      <div className={cn('flex justify-end', tiles && 'max-md:hidden')}>
        <TextAction
          onClick={() => setOpen((o) => !o)}
          icon={
            <Icon
              name="chevron-down"
              size={13}
              className={cn('transition-transform duration-300', open && 'rotate-180')}
            />
          }
          className="text-xs"
        >
          {open ? 'Colapsar resumen' : 'Ver resumen'}
        </TextAction>
      </div>
      <div
        className={cn(
          'grid grid-cols-2 gap-2 md:gap-4',
          tiles && 'max-md:hidden',
          columns === 2 && 'md:grid-cols-2',
          columns === 3 && 'md:grid-cols-3',
          columns === 4 && 'md:grid-cols-2 xl:grid-cols-4',
        )}
      >
        {children(open)}
      </div>
    </div>
  )
}

/** The detail under a card's figure, hidden when the summary is collapsed. */
export function SummaryDetail({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <Collapse open={open}>{children}</Collapse>
}

export type SummaryTileProps = {
  value: React.ReactNode
  label: string
  tone?: 'error' | 'accent'
}

/** One figure of the summary on a phone, where the full cards do not fit. */
export function SummaryTile({ value, label, tone }: SummaryTileProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-xl border px-3 py-2.5',
        tone === 'accent' ? 'border-accent-100 bg-accent-50' : 'border-border bg-white',
      )}
    >
      <span
        className={cn(
          'text-xl font-bold tabular-nums',
          tone === 'error' && 'text-destructive-900',
          tone === 'accent' && 'text-accent-900',
        )}
      >
        {value}
      </span>
      <span
        className={cn('text-2xs', tone === 'accent' ? 'text-accent-800' : 'text-muted-foreground')}
      >
        {label}
      </span>
    </div>
  )
}
