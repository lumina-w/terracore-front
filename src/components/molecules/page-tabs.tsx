import React from 'react'
import { Segmented } from '@/components/molecules/segmented'

/**
 * The section tabs of a page (Finanzas: Resumen, Ventas, Gastos...), under the page
 * header. Children are `Segment`s. The row scrolls sideways when the tabs do not fit,
 * and it stays visible with the page header when a list is on full screen
 * (`useListFullscreen`), so the section can be switched from there.
 */
export function PageTabs({
  ariaLabel,
  value,
  onValueChange,
  children,
}: {
  ariaLabel: string
  value: string
  onValueChange: (v: string) => void
  children: React.ReactNode
}) {
  return (
    <div data-fs-keep="tabs" className="overflow-x-auto">
      <Segmented
        ariaLabel={ariaLabel}
        value={value}
        onValueChange={onValueChange}
        className="w-max min-w-full"
      >
        {children}
      </Segmented>
    </div>
  )
}
