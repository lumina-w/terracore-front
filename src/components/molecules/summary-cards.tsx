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
          className={cn(
            'columns-2 -mb-2 gap-2 md:hidden [&>*]:mb-2 [&>*]:break-inside-avoid',
            tiles.length !== 2 && 'columns-3',
          )}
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
          'columns-2 -mb-2 gap-2 [&>*]:mb-2 [&>*]:break-inside-avoid md:-mb-4 md:gap-4 md:[&>*]:mb-4',
          tiles && 'max-md:hidden',
          columns === 3 && 'md:columns-3',
          columns === 4 && 'xl:columns-4',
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
  /** The state of the figure, with the colours of the KPI cards. */
  tone?: 'error' | 'warning' | 'success' | 'info' | 'pending'
}

const TILE_TONE: Record<NonNullable<SummaryTileProps['tone']>, { box: string; text: string }> = {
  error: { box: 'border-destructive-300 bg-destructive-100', text: 'text-destructive-900' },
  warning: { box: 'border-warning-300 bg-warning-100', text: 'text-warning-foreground' },
  success: { box: 'border-success-300 bg-success-100', text: 'text-success-foreground' },
  info: { box: 'border-info-300 bg-info-100', text: 'text-info-foreground' },
  pending: { box: 'border-pending-300 bg-pending-100', text: 'text-pending-foreground' },
}

/** One figure of the summary on a phone, where the full cards do not fit. */
export function SummaryTile({ value, label, tone }: SummaryTileProps) {
  const look = tone ? TILE_TONE[tone] : null
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-xl border px-3 py-2.5',
        look ? look.box : 'border-border bg-white',
      )}
    >
      <span className={cn('text-xl font-bold tabular-nums', look?.text)}>{value}</span>
      <span className={cn('text-2xs', look ? look.text : 'text-muted-foreground')}>{label}</span>
    </div>
  )
}
