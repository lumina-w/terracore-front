import React, { useState, useEffect } from 'react'
import { fmtQty } from '@/lib/quantity'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/icon-button'
import type { Insumo, StockMovement } from '@/features/insumos/types'
import { getStockMovements, STOCK_REASON_LABELS } from '@/features/insumos/insumosService'
import { getStockLevel } from '@/features/insumos/stock'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function fmtDateLong(iso: string): string {
  if (!iso) return '—'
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
  return v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—'
}

function Accordion({
  title,
  defaultOpen,
  children,
}: {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen ?? false)
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-white">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center justify-between bg-background px-4 py-3 text-left transition-colors duration-[120ms] hover:bg-muted"
      >
        <span className="text-md font-semibold text-foreground">{title}</span>
        <Icon
          name="chevron-down"
          size={15}
          className={cn(
            'text-muted-foreground transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="border-t border-border px-4 py-2">{children}</div>
        </div>
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 border-b border-muted py-2.5 text-md last:border-0">
      <span className="text-muted-foreground w-32 shrink-0">{label}</span>
      <span className="text-foreground font-medium flex-1">{value}</span>
    </div>
  )
}

const STOCK_BOX = {
  OK: {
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
    <Badge tone={level === 'OK' ? 'success' : level === 'Bajo' ? 'warning' : 'error'}>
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
  if (!iso) return '—'
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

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
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [isOpen, onClose])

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

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-primary-900/40 max-md:flex max-md:items-end"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full animate-tc-fade-up flex-col overflow-hidden rounded-t-3xl bg-card shadow-xl md:fixed md:inset-y-3 md:right-3 md:max-h-none md:w-[440px] md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-pill bg-border md:hidden" />
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-info-100">
              <Icon name="package" size={20} strokeWidth={1.75} className="text-info-foreground" />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                {supply.id}
              </p>
              <h2 className="truncate text-lg font-bold leading-tight tracking-tight text-foreground">
                {supply.nombre}
              </h2>
            </div>
          </div>
          <IconButton variant="ghost" onClick={onClose} aria-label="Cerrar">
            <Icon name="x" size={16} />
          </IconButton>
        </div>

        {/* Body — scroll container, inner div toma alto natural */}
        <div className="overflow-y-auto flex-1 min-h-0">
          <div className="flex flex-col gap-3 p-5">
            <StockBox cantidad={supply.cantidad} minimo={supply.minimo} unidad={supply.unidad} />
            <Accordion title="Información Básica" defaultOpen>
              <InfoRow label="Categoría" value={supply.categoria} />
              <InfoRow
                label="Sede"
                value={
                  supply.facility ? (
                    (resolveFacility?.(supply.facility) ?? (
                      <span className="text-muted-foreground italic font-normal">
                        Sede no disponible
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground italic font-normal">
                      Todas las sedes
                    </span>
                  )
                }
              />
              <InfoRow label="Unidad" value={supply.unidad} />
              <InfoRow
                label="Cantidad"
                value={
                  <span>
                    {fmtQty(supply.cantidad)}{' '}
                    <span className="text-muted-foreground font-normal">{supply.unidad}</span>
                  </span>
                }
              />
              <InfoRow
                label="Mínimo"
                value={
                  <span>
                    {supply.minimo}{' '}
                    <span className="text-muted-foreground font-normal">{supply.unidad}</span>
                  </span>
                }
              />
              <InfoRow
                label="Estado stock"
                value={<StockBadge cantidad={supply.cantidad} minimo={supply.minimo} />}
              />
              <InfoRow label="Proveedor" value={supply.proveedor || '—'} />
              <InfoRow
                label="Notas"
                value={
                  supply.nota ? (
                    <span className="whitespace-pre-wrap">{supply.nota}</span>
                  ) : (
                    <span className="text-muted-foreground italic font-normal">Sin notas</span>
                  )
                }
              />
            </Accordion>

            <Accordion title="Costo y Proveedor" defaultOpen>
              <InfoRow label="Costo unitario" value={fmtCOP(supply.unit_cost)} />
              <InfoRow
                label="Valor total"
                value={supply.unit_cost != null ? fmtCOP(supply.cantidad * supply.unit_cost) : '—'}
              />
              <InfoRow label="Última compra" value={fmtDateLong(supply.ultimaCompra)} />
              <InfoRow
                label="Días desde compra"
                value={
                  dias != null ? (
                    <span>
                      {dias} día{dias !== 1 ? 's' : ''}
                    </span>
                  ) : (
                    '—'
                  )
                }
              />
            </Accordion>

            <Accordion
              title={`Historial de movimientos${movements.length > 0 ? ` (${movements.length})` : ''}`}
            >
              {movLoading && <p className="text-sm text-muted-foreground">Cargando...</p>}
              {movError && <p className="text-sm text-destructive">{movError}</p>}
              {!movLoading && !movError && movements.length === 0 && (
                <p className="text-sm text-muted-foreground italic">Sin movimientos registrados.</p>
              )}
              {!movLoading && !movError && movements.length > 0 && (
                <div className="overflow-y-auto max-h-[280px] flex flex-col -mx-1 px-1">
                  {movements.map((m, i) => (
                    <div
                      key={m.id}
                      className={cn(
                        'flex items-start justify-between gap-3 px-2 py-2.5 rounded-lg',
                        i % 2 === 0 ? 'bg-background' : '',
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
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
                            {fmtQty(m.cantidadAnterior)} → {fmtQty(m.cantidadNueva)}{' '}
                            <span className="text-muted-foreground/60">{supply.unidad}</span>
                          </p>
                          {m.reason && STOCK_REASON_LABELS[m.reason] && (
                            <p className="text-xs text-muted-foreground mt-0.5 leading-tight">
                              {STOCK_REASON_LABELS[m.reason]}
                            </p>
                          )}
                          {m.nota && (
                            <p className="text-xs text-foreground/70 mt-0.5 leading-tight">
                              {m.nota}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-2">
                        <p className="text-xs font-medium text-foreground tabular-nums">
                          {fmtDateTime(m.createdAt)}
                        </p>
                        {(m.userFullName ?? m.userName) && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {m.userFullName ?? m.userName}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Accordion>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-border bg-background px-5 py-3.5 max-md:pb-6">
          {onAdjust && (
            <Button
              variant="primary"
              className="max-md:order-first max-md:w-full"
              iconLeft={<Icon name="arrow-up-down" size={14} />}
              onClick={() => onAdjust(supply)}
            >
              Ajustar stock
            </Button>
          )}
          {onEdit && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => onEdit(supply)}
            >
              Editar
            </Button>
          )}
          {onDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              onClick={() => onDelete(supply._uuid)}
            >
              Eliminar
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
