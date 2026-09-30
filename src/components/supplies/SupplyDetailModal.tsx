import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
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
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-muted text-left hover:bg-border/60 transition-colors duration-[120ms] cursor-pointer"
      >
        <span className="text-sm font-semibold text-foreground">{title}</span>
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
          <div className="px-4 py-3 border-t border-border">{children}</div>
        </div>
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-sm py-1.5 border-b border-border last:border-0">
      <span className="text-muted-foreground w-32 shrink-0">{label}</span>
      <span className="text-foreground font-medium flex-1">{value}</span>
    </div>
  )
}

function StockBadge({ cantidad, minimo }: { cantidad: number; minimo: number }) {
  const level = getStockLevel(cantidad, minimo)

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border',
        level === 'OK' && 'bg-success-100 text-success-foreground border-success-300',
        level === 'Bajo' && 'bg-warning-100 text-warning-foreground border-warning-300',
        level === 'Crítico' && 'bg-destructive-100 text-destructive-900 border-destructive-300',
      )}
    >
      {level}
    </span>
  )
}

export interface SupplyDetailModalProps {
  supply: Insumo
  isOpen: boolean
  onClose: () => void
  onEdit?: (supply: Insumo) => void
  onDelete?: (supplyId: string) => void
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <div
        className="bg-card rounded-xl shadow-xl w-full max-w-2xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden animate-tc-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-info-100 flex items-center justify-center shrink-0">
              <Icon name="package" size={20} strokeWidth={1.75} className="text-info-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide font-mono">
                {supply.id}
              </p>
              <h2 className="text-lg font-bold text-foreground tracking-tight truncate leading-tight">
                {supply.nombre}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-[120ms] cursor-pointer shrink-0"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        {/* Body — scroll container, inner div toma alto natural */}
        <div className="overflow-y-auto flex-1 min-h-0">
          <div className="px-5 py-4 flex flex-col gap-3">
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
                    {supply.cantidad}{' '}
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
                        i % 2 === 0 ? 'bg-muted/50' : '',
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 mt-0.5 border',
                            m.tipo === 'entrada'
                              ? 'bg-success-100 text-success-700 border-success-300'
                              : 'bg-destructive-100 text-destructive-700 border-destructive-300',
                          )}
                        >
                          {m.tipo === 'entrada' ? '+' : '−'}
                          {m.cantidad}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {m.cantidadAnterior} → {m.cantidadNueva}{' '}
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
        <div className="px-6 py-3.5 border-t border-border bg-muted shrink-0 flex items-center justify-end gap-2.5">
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
