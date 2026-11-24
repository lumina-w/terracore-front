import { useState } from 'react'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import {
  DetailModal,
  DetailNote,
  DetailSection,
  InfoGrid,
  InfoTile,
} from '@/components/molecules/detail-modal'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { ProductionTypeIcon } from '@/components/ui/production-type-icon'
import { fmtQty } from '@/lib/quantity'
import type { BatchMovement } from '@/hooks/useBatchMovements'
import { batchBranch, batchProductionCost } from './batchFields'
import { fmtCOP } from './numbers'
import { BATCH_STATUS_LABEL, type LoteProd } from './types'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function fmtDateLong(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

const STATUS_BADGE: Record<string, string> = {
  disponible: 'bg-success-100 text-success-foreground',
  agotado: 'bg-muted text-muted-foreground',
  anulado: 'bg-destructive-100 text-destructive-900',
}

/** A line of the stock history: a sale, an exit or an adjustment. */
export interface StockLine {
  id: string
  date: string
  label: string
  /** Signed: what it did to the balance. */
  quantity: number
  movement?: BatchMovement
}

export interface BatchDetailModalProps {
  batch: LoteProd
  isOpen: boolean
  onClose: () => void
  onEdit?: (batch: LoteProd) => void
  onDelete?: (batchId: string) => void
  /** Record an exit (a sale goes to Finanzas). */
  onExit?: (batch: LoteProd) => void
  onAdjust?: (batch: LoteProd) => void
  onVoid?: (batch: LoteProd) => void
  /** Shows a delete button on each exit and adjustment (a sale is deleted in Finanzas). */
  onDeleteMovement?: (movement: BatchMovement) => void | Promise<void>
  resolveUser?: (uuid: string) => string
  resolveFacility?: (id: string) => string | null
  /** The origin in words: animal codes, or the crop cycle. */
  origin?: string
  available: number
  stockLines: StockLine[]
  unitCostOf?: (supplyId: string) => number | null | undefined
}

/**
 * The info modal of a production batch, on the shared `DetailModal`: what was
 * obtained and from where, what it cost, and what happened to it after
 * (sales, exits and adjustments) with what is left.
 */
export function BatchDetailModal({
  batch,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onExit,
  onAdjust,
  onVoid,
  onDeleteMovement,
  resolveUser,
  resolveFacility,
  origin,
  available,
  stockLines,
  unitCostOf = () => null,
}: BatchDetailModalProps) {
  const [deleting, setDeleting] = useState<StockLine | null>(null)
  const [busy, setBusy] = useState(false)
  if (!isOpen) return null
  const status = batch.estado ?? 'disponible'
  const voided = status === 'anulado'
  const canDeleteMovement = !!onDeleteMovement && !voided

  const confirmDelete = async () => {
    if (!deleting?.movement || !onDeleteMovement) return
    setBusy(true)
    try {
      await onDeleteMovement(deleting.movement)
      setDeleting(null)
    } catch {
      // The page already told why; the dialog stays open to retry or cancel.
    } finally {
      setBusy(false)
    }
  }
  const cost = batchProductionCost(batch, unitCostOf)
  const sede = batch.facility ? (resolveFacility?.(batch.facility) ?? '-') : 'Sin sede'

  const footerActions = [
    ...(onExit && !voided && available > 0
      ? [{ label: 'Registrar salida', icon: 'package-minus', onClick: () => onExit(batch) }]
      : []),
    ...(onAdjust && !voided
      ? [{ label: 'Ajustar existencias', icon: 'arrow-up-down', onClick: () => onAdjust(batch) }]
      : []),
    ...(onVoid && !voided
      ? [{ label: 'Anular lote', icon: 'ban', danger: true, onClick: () => onVoid(batch) }]
      : []),
  ]

  return (
    <DetailModal
      icon={
        <ProductionTypeIcon
          tipo={batch.producto}
          rama={batchBranch(batch)}
          size={48}
          className="rounded-[14px]"
        />
      }
      title={batch.nombre || batch.productoNombre || batch.producto}
      meta={`${batch.id || 'Sin ID aún'} · ${batch.producto}`}
      badge={
        <span
          className={`inline-flex rounded-pill px-2 py-0.5 text-xs font-semibold ${STATUS_BADGE[status]}`}
        >
          {BATCH_STATUS_LABEL[status]}
        </span>
      }
      onClose={onClose}
      onDelete={onDelete ? () => onDelete(batch._uuid) : undefined}
      onEdit={onEdit && !voided ? () => onEdit(batch) : undefined}
      moreActions={footerActions.length > 0 ? footerActions : undefined}
    >
      <div className="flex items-end justify-between rounded-xl bg-background px-4 py-3.5">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">Disponible</span>
          <span className="text-2xl font-bold tabular-nums text-foreground">
            {fmtQty(available)}{' '}
            <span className="text-sm font-normal text-muted-foreground">{batch.unidad}</span>
          </span>
        </div>
        <span className="text-xs text-muted-foreground">
          de {fmtQty(batch.cantidad)} {batch.unidad} producidos
        </span>
      </div>
      {voided && (
        <p className="m-0 rounded-xl bg-destructive-100 px-3.5 py-3 text-sm text-destructive-900">
          Anulado el {fmtDateLong(batch.voidedAt ?? '')}
          {batch.voidReason ? `: ${batch.voidReason}` : ''}. Sus insumos volvieron al stock.
        </p>
      )}

      <InfoGrid>
        <InfoTile icon="git-branch" label="Rama" value={batchBranch(batch)} />
        <InfoTile icon="tag" label="Producto" value={batch.productoNombre || '-'} />
        <InfoTile icon="calendar" label="Fecha" value={fmtDateLong(batch.fecha)} />
        <InfoTile icon="map-pin" label="Ubicación" value={batch.ubicacion || '-'} />
        <InfoTile icon="warehouse" label="Sede" value={sede} />
        <InfoTile
          icon={batch.rama === 'agricola' ? 'sprout' : 'paw-print'}
          label="Origen"
          value={origin || '-'}
        />
        {batch.area != null && (
          <InfoTile icon="ruler" label="Área cosechada" value={`${batch.area} ha`} />
        )}
        <InfoTile
          icon="user"
          label="Responsable"
          value={resolveUser ? resolveUser(batch.responsable ?? '') : batch.responsable || '-'}
        />
        <InfoTile
          icon="clock"
          label="Horas de trabajo"
          value={batch.horas != null ? `${batch.horas} h` : '-'}
        />
      </InfoGrid>

      <DetailSection title="Costo de producción">
        <div className="grid grid-cols-2 gap-2 md:gap-2.5">
          <InfoTile icon="package" label="Insumos" value={fmtCOP(cost.supplies)} />
          <InfoTile icon="receipt" label="Costo extra" value={fmtCOP(cost.extra)} />
          <InfoTile icon="wallet" label="Costo total" value={fmtCOP(cost.total)} />
          <InfoTile
            icon="divide"
            label={`Costo por ${batch.unidad || 'unidad'}`}
            value={cost.perUnit != null ? fmtCOP(cost.perUnit) : '-'}
          />
          <InfoTile
            icon="badge-dollar-sign"
            label={`Precio de venta por ${batch.unidad || 'unidad'}`}
            value={batch.sale_price != null ? fmtCOP(batch.sale_price) : '-'}
            className="col-span-2"
          />
        </div>
      </DetailSection>

      <DetailSection
        title={`Insumos consumidos${batch.suppliesUsed.length ? ` (${batch.suppliesUsed.length})` : ''}`}
      >
        {batch.suppliesUsed.length === 0 ? (
          <p className="m-0 text-sm italic text-muted-foreground">Sin insumos registrados.</p>
        ) : (
          <div className="rounded-xl border border-border">
            {batch.suppliesUsed.map((s, i) => {
              const unit = s.unit_cost ?? (s.supply_id ? unitCostOf(s.supply_id) : null)
              return (
                <div
                  key={i}
                  className="flex items-center gap-3 border-b border-muted px-3.5 py-3 last:border-0"
                >
                  <span className="flex-1 text-sm font-semibold text-foreground">{s.name}</span>
                  <span className="text-sm tabular-nums text-foreground">
                    {fmtQty(s.quantity)} {s.unit}
                  </span>
                  {unit != null && (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {fmtCOP(unit * s.quantity)}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </DetailSection>

      <DetailSection title="Salidas y ajustes">
        {stockLines.length === 0 ? (
          <p className="m-0 text-sm italic text-muted-foreground">
            Todavía no sale nada de este lote.
          </p>
        ) : (
          <div className="rounded-xl border border-border">
            {stockLines.map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-3 border-b border-muted px-3.5 py-2.5 text-sm last:border-0"
              >
                <span className="w-24 shrink-0 text-xs text-muted-foreground">
                  {fmtDateLong(l.date)}
                </span>
                <span className="flex-1 text-foreground">{l.label}</span>
                <span className="font-semibold tabular-nums">
                  {l.quantity > 0 ? '+' : ''}
                  {fmtQty(l.quantity)} {batch.unidad}
                </span>
                {canDeleteMovement && l.movement && (
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={`Eliminar ${l.movement.kind === 'ajuste' ? 'ajuste' : 'salida'} del ${fmtDateLong(l.date)}`}
                    onClick={() => setDeleting(l)}
                  >
                    <Icon name="trash-2" size={14} />
                  </IconButton>
                )}
              </div>
            ))}
          </div>
        )}
      </DetailSection>

      <DetailNote note={batch.notas} />

      {deleting?.movement && (
        <DeleteConfirmModal
          title={deleting.movement.kind === 'ajuste' ? 'Eliminar ajuste' : 'Eliminar salida'}
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{deleting.label}</strong> del{' '}
              {fmtDateLong(deleting.date)}?
            </>
          }
          guidance="Úsalo solo si lo registraste por error: lo que salió o se ajustó vuelve a contar en lo disponible del lote."
          busy={busy}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </DetailModal>
  )
}
