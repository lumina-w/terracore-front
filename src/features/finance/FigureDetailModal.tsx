import { useEffect, useState } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { useActiveFacility } from '@/context/facility-context'
import { readSnapshot } from '@/lib/localMetrics'
import { cn } from '@/lib/utils'
import { FIGURE_LABEL, fetchFigureDetail, localFigureDetail } from '@/features/finance/figureDetail'
import { fmtDate, fmtMoney, fmtPeriod } from '@/features/finance/format'
import type { DetailFigure, DetailResponse, DetailRow } from '@/features/finance/moneyTypes'
import { ModalCloseButton } from '@/components/molecules/modal-close'

/** A record a row of the detail leads to: a money record of Finanzas, or another module. */
export type OpenTarget =
  | { kind: 'sale' | 'expense' | 'purchase'; id: string }
  | { kind: 'animal' | 'health_event' | 'crop' | 'supply' | 'tool' | 'loss'; id: string }

function targetOf(row: DetailRow): OpenTarget {
  if (row.model === 'payment' && row.parent_model && row.parent_id) {
    return { kind: row.parent_model, id: row.parent_id }
  }
  return { kind: row.model as OpenTarget['kind'], id: row.id }
}

/**
 * The records behind one figure of the summary, each one opening its source
 * record. Online the server lists them; without a connection they are computed
 * on this device from the same data.
 */
export function FigureDetailModal({
  figure,
  start,
  end,
  onClose,
  onOpen,
}: {
  figure: DetailFigure
  start: string
  end: string
  onClose: () => void
  onOpen: (target: OpenTarget) => void
}) {
  const { facilityId } = useActiveFacility()
  const [data, setData] = useState<DetailResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    const load = async () => {
      try {
        return await fetchFigureDetail(figure, start, end, facilityId)
      } catch (e) {
        if (!(e instanceof TypeError)) throw e
        return localFigureDetail(await readSnapshot(), figure, start, end, facilityId)
      }
    }
    load()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [figure, start, end, facilityId])

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [onClose])

  return createPortal(
    <ModalLayer
      className="z-50 bg-primary-900/40 backdrop-blur-[2px] md:p-6"
      onBackdropClick={onClose}
    >
      <div
        role="dialog"
        aria-label={FIGURE_LABEL[figure]}
        onClick={(e) => e.stopPropagation()}
        className="bg-card shadow-xl w-full h-full md:h-auto md:max-w-2xl md:max-h-[calc(100vh-3rem)] md:rounded-2xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-border shrink-0">
          <h2 className="text-lg font-bold text-foreground tracking-tight">
            {FIGURE_LABEL[figure]}
          </h2>
          <p className="text-sm text-muted-foreground">{fmtPeriod(start, end)}</p>
        </div>
        <div className="overflow-y-auto flex-1">
          {error && <p className="px-6 py-4 text-sm text-destructive-900">{error}</p>}
          {!error && !data && <p className="px-6 py-4 text-sm text-muted-foreground">Cargando…</p>}
          {data && data.results.length === 0 && (
            <p className="px-6 py-4 text-sm text-muted-foreground">
              No hay registros detrás de esta cifra en el período.
            </p>
          )}
          {data && data.results.length > 0 && (
            <ul className="divide-y divide-border">
              {data.results.map((row) => (
                <li key={`${row.model}:${row.id}`}>
                  <button
                    type="button"
                    onClick={() => onOpen(targetOf(row))}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 px-6 py-3 text-left cursor-pointer',
                      'hover:bg-background focus-visible:outline-none focus-visible:bg-background',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground truncate">
                        {row.label}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {row.date ? fmtDate(row.date) : '-'}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold tabular-nums">
                        {fmtMoney(row.amount)}
                      </span>
                      <Icon name="chevron-right" size={14} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-6 py-3.5 border-t border-border bg-background shrink-0 flex items-center justify-between gap-2.5">
          <span className="text-sm font-semibold tabular-nums">
            {data ? `${data.count} registro(s) · ${fmtMoney(data.total)}` : ''}
          </span>
          <ModalCloseButton onClick={onClose} />
        </div>
      </div>
    </ModalLayer>,
    document.body,
  )
}
