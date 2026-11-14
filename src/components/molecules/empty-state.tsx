import React from 'react'
import { Icon } from '@/components/ui/icon'
import { cn } from '@/lib/utils'

type EmptyStateProps = {
  /** Lucide icon name of the module ("rabbit", "sprout"...). */
  icon?: string
  /** "Sin animales registrados", or what is missing in this view. */
  title: React.ReactNode
  description?: React.ReactNode
  /**
   * The list has records but the filters hide all of them: the icon and title
   * switch to "Sin resultados" and `description` should say what is filtering.
   */
  filtered?: boolean
  action?: React.ReactNode
  /** A drawing, such as the outline of the chart the panel will hold; the icon then moves left of the title. */
  illustration?: React.ReactNode
  className?: string
}

/**
 * The one empty state of the app (lists, tables, card grids and panels): the
 * module's icon, a title and a hint. Modules only choose the words and the icon;
 * the look never changes. A table with nothing to show renders this instead of
 * its headers.
 */
export function EmptyState({
  icon = 'inbox',
  title,
  description,
  filtered = false,
  action,
  illustration,
  className,
}: EmptyStateProps) {
  const hint = filtered
    ? (description ?? 'No hay registros que coincidan con los filtros.')
    : description
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 px-5 py-12 text-center text-sm text-muted-foreground',
        className,
      )}
    >
      {illustration ? (
        // With a drawing, the drawing leads and the module icon sits left of the title.
        <>
          {illustration}
          <span className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Icon
              name={filtered ? 'search-x' : icon}
              size={18}
              className="text-muted-foreground/60"
            />
            {filtered ? 'Sin resultados' : title}
          </span>
        </>
      ) : (
        <>
          <Icon
            name={filtered ? 'search-x' : icon}
            size={36}
            className="text-muted-foreground/40"
          />
          <span className="text-base font-semibold text-foreground">
            {filtered ? 'Sin resultados' : title}
          </span>
        </>
      )}
      {hint && <span className="max-w-md leading-relaxed">{hint}</span>}
      {action}
    </div>
  )
}
