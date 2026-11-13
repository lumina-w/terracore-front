import { useState, useEffect } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import {
  DetailModal,
  DetailNote,
  DetailSection,
  InfoGrid,
  InfoTile,
} from '@/components/molecules/detail-modal'
import { SupplyTypeIcon } from '@/components/ui/supply-type-icon'
import { fmtQty } from '@/lib/quantity'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { DeleteButton } from '@/components/ui/action-buttons'
import { Badge } from '@/components/ui/badge'
import type { Insumo, StockMovement } from '@/features/insumos/types'
import { getStockMovements, STOCK_REASON_LABELS } from '@/features/insumos/insumosService'
import { getStockLevel } from '@/features/insumos/stock'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function fmtDateLong(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso + 'T12:00:00')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

function daysSince(iso: string): number | null {
  if (!iso) return null
  const d = new Date(iso + 'T12:00:00')
  const now = new Date()
  now.setHours(12, 0, 0, 0)
  return Math.round((now.getTime() - d.getTime()) / 86400000)
}

function fmtCOP(v?: number | null): string {
  return v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-'
}

const STOCK_BOX = {
  Suficiente: {
    shell: 'bg-success-100 border-success-300',
    text: 'text-success-foreground',
    bar: 'bg-success',
    label: 'Stock suficiente',
  },
  Bajo: {
    shell: 'bg-warning-100 border-warning-300',
    text: 'text-warning-foreground',
    bar: 'bg-warning-dot',
    label: 'Stock bajo',
  },
  Crítico: {
    shell: 'bg-destructive-100 border-destructive-300',
    text: 'text-destructive-900',
    bar: 'bg-destructive',
    label: 'Stock crítico',
  },
} as const

function StockBox({
  cantidad,
  minimo,
  unidad,
}: {
  cantidad: number
  minimo: number
  unidad: string
}) {
  const level = getStockLevel(cantidad, minimo)
  const tone = STOCK_BOX[level]
  const pct = minimo > 0 ? Math.min(100, (cantidad / (minimo * 2)) * 100) : 100
  return (
    <div className={cn('flex flex-col gap-2.5 rounded-xl border p-4', tone.shell, tone.text)}>
      <div className="flex items-center justify-between text-sm font-semibold">
        <span>Stock actual</span>
        <span>{tone.label}</span>
      </div>
      <span className="text-[28px] font-bold leading-none tabular-nums max-md:text-[26px]">
        {fmtQty(cantidad)} <span className="text-md font-medium">{unidad}</span>
      </span>
      <div className="h-2 overflow-hidden rounded-pill bg-white/70" aria-hidden>
        <div className={cn('h-full rounded-pill', tone.bar)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs">
        Mínimo {minimo} {unidad}
      </span>
    </div>
  )
}

function StockBadge({ cantidad, minimo }: { cantidad: number; minimo: number }) {
  const level = getStockLevel(cantidad, minimo)

  return (
    <Badge tone={level === 'Suficiente' ? 'success' : level === 'Bajo' ? 'warning' : 'error'}>
      {level}
    </Badge>
  )
}

export interface SupplyDetailModalProps {
  supply: Insumo
  isOpen: boolean
  onClose: () => void
  onEdit?: (supply: Insumo) => void
  onDelete?: (supplyId: string) => void
  onAdjust?: (supply: Insumo) => void
  /** Resolves a facility id to its display name. Absent supply.facility reads as unassigned. */
  resolveFacility?: (facilityId: string) => string | null
}

function fmtDateTime(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** The info modal of a supply, on the shared `DetailModal` (same look as Animales and Cultivos). */
export function SupplyDetailModal({
  supply,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onAdjust,
  resolveFacility,
}: SupplyDetailModalProps) {
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [movLoading, setMovLoading] = useState(false)
  const [movError, setMovError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setMovLoading(true)
    setMovError(null)
    getStockMovements(supply._uuid)
      .then(setMovements)
      .catch((e) => setMovError(e instanceof Error ? e.message : 'Error al cargar historial'))
      .finally(() => setMovLoading(false))
  }, [isOpen, supply._uuid])

  if (!isOpen) return null

  const dias = daysSince(supply.ultimaCompra)
  const sede = supply.facility
    ? (resolveFacility?.(supply.facility) ?? 'Sede no disponible')
    : 'Todas las sedes'

  return (
    <DetailModal
      icon={<SupplyTypeIcon tipo={supply.categoria} size={48} className="rounded-[14px]" />}
      title={supply.nombre}
      meta={`${supply.id} · ${supply.categoria}`}
      badge={<StockBadge cantidad={supply.cantidad} minimo={supply.minimo} />}
      onClose={onClose}
      actions={
        <>
          {onAdjust && (
            <Button
              variant="outline"
              iconLeft={<Icon name="arrow-up-down" size={16} />}
              onClick={() => onAdjust(supply)}
            >
              Ajustar stock
            </Button>
          )}
          {onDelete && <DeleteButton onClick={() => onDelete(supply._uuid)} />}
          {onEdit && (
            <Button
              variant="primary"
              iconLeft={<Icon name="pencil" size={16} />}
              onClick={() => onEdit(supply)}
            >
              Editar
            </Button>
          )}
        </>
      }
    >
      <StockBox cantidad={supply.cantidad} minimo={supply.minimo} unidad={supply.unidad} />

      <InfoGrid>
        <InfoTile icon="tag" label="Tipo" value={supply.categoria} />
        <InfoTile icon="truck" label="Proveedor" value={supply.proveedor || '-'} />
        <InfoTile
          icon="package"
          label="Cantidad"
          value={`${fmtQty(supply.cantidad)} ${supply.unidad}`}
        />
        <InfoTile
          icon="triangle-alert"
          label="Mínimo"
          value={`${fmtQty(supply.minimo)} ${supply.unidad}`}
        />
        <InfoTile icon="map-pin" label="Ubicación" value={supply.ubicacion || 'Sin ubicación'} />
        <InfoTile icon="warehouse" label="Sede" value={sede} />
        <InfoTile icon="wallet" label="Costo unit." value={fmtCOP(supply.unit_cost)} />
        <InfoTile
          icon="circle-dollar-sign"
          label="Valor total"
          value={supply.unit_cost != null ? fmtCOP(supply.cantidad * supply.unit_cost) : '-'}
        />
        <InfoTile icon="calendar" label="Última compra" value={fmtDateLong(supply.ultimaCompra)} />
        <InfoTile
          icon="clock"
          label="Días desde compra"
          value={dias != null ? `${dias} día${dias !== 1 ? 's' : ''}` : '-'}
        />
      </InfoGrid>

      <DetailSection
        title={`Historial de movimientos${movements.length > 0 ? ` (${movements.length})` : ''}`}
      >
        {movLoading && <ListSkeleton rows={3} label="Cargando movimientos…" />}
        {movError && (
          <p className="text-sm text-destructive-900">
            No se pudo cargar el historial ({movError}). Intenta de nuevo en unos minutos.
          </p>
        )}
        {!movLoading && !movError && movements.length === 0 && (
          <p className="text-sm text-muted-foreground">Sin movimientos registrados.</p>
        )}
        {!movLoading && !movError && movements.length > 0 && (
          <div
            className={cn(
              'flex flex-col rounded-xl border border-border',
              movements.length > 5 && 'max-h-[280px] overflow-y-auto',
            )}
          >
            {movements.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 border-b border-muted px-3.5 py-3 last:border-0"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <Badge
                    tone={m.tipo === 'entrada' ? 'success' : 'error'}
                    dot={false}
                    className="mt-0.5 shrink-0"
                  >
                    {m.tipo === 'entrada' ? '+' : '−'}
                    {fmtQty(m.cantidad)}
                  </Badge>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {fmtQty(m.cantidadAnterior)} → {fmtQty(m.cantidadNueva)} {supply.unidad}
                    </p>
                    {m.reason && STOCK_REASON_LABELS[m.reason] && (
                      <p className="mt-0.5 text-xs leading-tight text-muted-foreground">
                        {STOCK_REASON_LABELS[m.reason]}
                      </p>
                    )}
                    {m.nota && (
                      <p className="mt-0.5 text-xs leading-tight text-foreground/70">{m.nota}</p>
                    )}
                  </div>
                </div>
                <div className="ml-2 shrink-0 text-right">
                  <p className="text-xs font-medium tabular-nums text-foreground">
                    {fmtDateTime(m.createdAt)}
                  </p>
                  {(m.userFullName ?? m.userName) && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {m.userFullName ?? m.userName}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </DetailSection>

      <DetailNote note={supply.nota} />
    </DetailModal>
  )
}
