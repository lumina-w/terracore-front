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
  className,
}: {
  children: (open: boolean) => React.ReactNode
  columns?: 2 | 3 | 4
  className?: string
}) {
  const [open, setOpen] = useState(true)
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex justify-end">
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
