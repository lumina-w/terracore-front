/**
 * MovimientosTable tbody rows + mobile cards for the stock-movements list.
 *
 * Movimientos is a history: it is read only. A wrong movement is corrected with
 * a new stock adjustment of the supply, which keeps both on record.
 */
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/molecules/empty-state'
import { fmtQty } from '@/lib/quantity'
import { Badge } from '@/components/ui/badge'
import { DataRow, DateCell, NameCell, NoteCell, QtyCell, TD } from '@/components/shared/DataTable'
import type { GlobalMovement } from '@/features/insumos/insumosService'
import { STOCK_REASON_LABELS } from '@/features/insumos/insumosService'

// ── desktop td helpers ────────────────────────────────────────────────────────

function TipoBadge({ tipo }: { tipo: 'entrada' | 'salida' }) {
  return (
    <Badge tone={tipo === 'entrada' ? 'success' : 'error'}>
      {tipo === 'entrada' ? 'Entrada' : 'Salida'}
    </Badge>
  )
}

// ── main component ────────────────────────────────────────────────────────────

export interface MovimientosTableProps {
  /** Paginated rows to render */
  paginated: GlobalMovement[]
  /** Total after filtering (used to show empty-state message) */
  filteredCount: number
  fmtDateTime: (iso: string) => string
}

export function MovimientosTable({ paginated, filteredCount, fmtDateTime }: MovimientosTableProps) {
  const emptyRow = (
    <tr>
      <td colSpan={9}>
        <EmptyState icon="search-x" title="Sin resultados" filtered />
      </td>
    </tr>
  )

  return (
    <>
      {/* ── DESKTOP tbody ── */}
      <tbody>
        {filteredCount === 0
          ? emptyRow
          : paginated.map((m) => (
              <DataRow key={m.id}>
                {/* Insumo */}
                <NameCell name={m.supplyName} code={m.supplyCode} />
                {/* Tipo */}
                <td className="px-4 py-3">
                  <TipoBadge tipo={m.tipo} />
                </td>
                {/* Cantidad */}
                <QtyCell value={fmtQty(m.cantidad)} />
                {/* Anterior */}
                <QtyCell value={fmtQty(m.cantidadAnterior)} />
                {/* Nuevo */}
                <QtyCell value={fmtQty(m.cantidadNueva)} />
                {/* Motivo */}
                <td className={cn(TD, 'whitespace-nowrap')}>
                  {m.reason && STOCK_REASON_LABELS[m.reason.trim()]
                    ? STOCK_REASON_LABELS[m.reason.trim()]
                    : '-'}
                </td>
                {/* Usuario */}
                <td className="px-4 py-3 text-muted-foreground">
                  {m.userFullName ?? m.userName ?? '-'}
                </td>
                {/* Fecha */}
                <DateCell value={fmtDateTime(m.createdAt)} className="text-xs" />
                {/* Notas */}
                <NoteCell
                  note={m.nota && !STOCK_REASON_LABELS[m.nota.trim()] ? m.nota : null}
                  maxWidthClass="max-w-[220px]"
                />
              </DataRow>
            ))}
      </tbody>

      {/* ── MOBILE cards (rendered outside tbody via React.Fragment trick in caller) ── */}
      {/* Note: caller wraps desktop in <table>, mobile is rendered separately.       */}
      {/* This export also provides a MobileCards sub-component for the mobile view.   */}
    </>
  )
}

// ── MobileCards: separate export for mobile rendering ───────────────────────

export function MovimientosMobileCards({
  paginated,
  filteredCount,
  fmtDateTime,
}: MovimientosTableProps) {
  if (filteredCount === 0) {
    return <EmptyState icon="history" title="Sin movimientos registrados" filtered />
  }

  return (
    <>
      {paginated.map((m) => (
        <div
          key={m.id}
          className="flex flex-col gap-1.5 rounded-xl border border-border bg-white p-3.5"
        >
          {/* Header row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Badge
                tone={m.tipo === 'entrada' ? 'success' : 'error'}
                dot={false}
                className="shrink-0"
              >
                {m.tipo === 'entrada' ? '+' : '−'}
                {fmtQty(m.cantidad)}
              </Badge>
              <span className="break-words text-md font-semibold text-foreground">
                {m.supplyName}
              </span>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">
              {fmtDateTime(m.createdAt)}
            </span>
          </div>

          {/* Meta row */}
          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
            <span className="font-mono text-muted-foreground/70">{m.supplyCode}</span>
            <span>
              {fmtQty(m.cantidadAnterior)} → {fmtQty(m.cantidadNueva)}
            </span>
            {(m.userFullName ?? m.userName) && <span>· {m.userFullName ?? m.userName}</span>}
            {m.reason && STOCK_REASON_LABELS[m.reason.trim()] && (
              <span>· {STOCK_REASON_LABELS[m.reason.trim()]}</span>
            )}
          </div>

          {/* Nota */}
          {m.nota && !STOCK_REASON_LABELS[m.nota.trim()] && (
            <p className="text-xs text-foreground/80 break-words">{m.nota}</p>
          )}
        </div>
      ))}
    </>
  )
}
