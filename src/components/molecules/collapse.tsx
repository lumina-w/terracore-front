import React from 'react'
import { cn } from '@/lib/utils'

/**
 * Opens and closes its content by animating the height and the opacity, never
 * in a jump: the summary details behind "Colapsar resumen" in every module.
 * Closed, the content stays mounted but inert (no focus, no screen reader).
 */
export function Collapse({
  open,
  children,
  className,
}: {
  open: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-300 ease-in-out',
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden" inert={!open}>
        {children}
      </div>
    </div>
  )
}
