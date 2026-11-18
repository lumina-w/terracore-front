import React from 'react'
import { Icon } from '@/components/ui/icon'
import { ClearFiltersButton } from '@/components/molecules/module-actions'

/**
 * The banner on top of every history view (Movimientos of Insumos, Historial of
 * Producción): what the history holds, how many records are on screen and the
 * "Limpiar filtros" button.
 */
export function HistoryNotice({
  children,
  shown,
  total,
  noun,
  hasFilter,
  onClearFilters,
}: {
  /** What the history holds. */
  children: React.ReactNode
  shown: number
  total: number
  /** Singular and plural of what is counted: ['movimiento', 'movimientos']. */
  noun: [string, string]
  hasFilter: boolean
  onClearFilters: () => void
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-accent-100 bg-accent-50 px-4 py-3 text-sm text-accent-700">
      <Icon name="info" size={16} className="shrink-0" />
      <div className="flex-1">
        <p>{children}</p>
        <p className="mt-0.5 text-xs opacity-80">
          {shown !== total
            ? `${shown} de ${total} ${noun[1]}`
            : `${total} ${total === 1 ? noun[0] : noun[1]} en total`}
        </p>
      </div>
      <ClearFiltersButton
        size="sm"
        disabled={!hasFilter}
        onClick={onClearFilters}
        className="max-md:hidden"
      />
    </div>
  )
}
