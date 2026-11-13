import React from 'react'
import { cn } from '@/lib/utils'

/**
 * The card of every module list (Animales, Cultivos, Insumos, Herramientas,
 * Producción, Salud animal): from `lg` a white bordered card whose first row is
 * the search and filter bar, then the table, the cards or the `EmptyState`.
 * Below `lg` it is a plain column. Modules fill it; they never draw their own.
 */
export function ListPanel({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden">
      {children}
    </section>
  )
}

/**
 * The search and filter bar on top of a `ListPanel`. By default its groups are
 * pushed to both ends; `centered` lays three groups as left, centre (the tabs)
 * and right.
 */
export function ListPanelHeader({
  centered = false,
  children,
}: {
  centered?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 lg:p-4 lg:border-b lg:border-border',
        centered
          ? 'lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4'
          : 'lg:flex-row lg:flex-wrap lg:items-center lg:justify-between',
      )}
    >
      {children}
    </div>
  )
}
