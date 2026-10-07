import React, { useEffect } from 'react'
import { fmtQty } from '@/lib/quantity'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import type { LoteProd } from './types'
import { fmtCOP } from './numbers'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function fmtDateLong(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso + 'T12:00:00')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

function DataTile({
  label,
  icon,
  children,
}: {
  label: string
  icon: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-background px-3.5 py-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon name={icon} size={14} />
        {label}
      </span>
      <span className="text-md font-bold text-foreground break-words">{children}</span>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-sm py-2.5 border-b border-muted last:border-0">
      <span className="text-muted-foreground w-36 shrink-0">{label}</span>
      <span className="text-foreground font-medium flex-1">{value}</span>
    </div>
  )
}

export interface BatchDetailModalProps {
  batch: LoteProd
  isOpen: boolean
  onClose: () => void
  onEdit?: (batch: LoteProd) => void
  onDelete?: (batchId: string) => void
  resolveUser?: (uuid: string) => string
  /** Facility name for an id, or null when it is not in the list. */
  resolveFacility?: (id: string) => string | null
  /** Crop label (code and type) for an id, or null when it is not visible. */
  resolveCrop?: (id: string) => string | null
}

const muted = (text: string) => (
  <span className="text-muted-foreground italic font-normal">{text}</span>
)

export function BatchDetailModal({
  batch,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  resolveUser,
  resolveFacility,
  resolveCrop,
}: BatchDetailModalProps) {
  useEffect(() => {
    if (!isOpen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end bg-primary-900/40 md:block" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Detalle del lote ${batch.id || batch.producto}`}
        className="bg-card shadow-xl w-full max-h-[88vh] rounded-t-3xl md:rounded-2xl md:fixed md:top-3 md:right-3 md:bottom-3 md:w-[460px] md:max-h-none flex flex-col overflow-hidden animate-tc-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-pill bg-border-strong md:hidden" />
        {/* Header */}
        <div className="px-5 py-4 border-b border-border shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-10 rounded-lg bg-success-100 flex items-center justify-center shrink-0">
              <Icon
                name="layers"
                size={20}
                strokeWidth={1.75}
                className="text-success-foreground"
              />
            </div>
            <div className="min-w-0">
              <p className="text-2xs font-semibold text-muted-foreground uppercase tracking-[0.06em] font-mono">
                {batch.id || 'Sin código aún'}
              </p>
              <h2 className="text-lg font-bold text-foreground tracking-tight truncate leading-tight">
                {batch.producto}
              </h2>
            </div>
          </div>
          <IconButton variant="ghost" aria-label="Cerrar" onClick={onClose}>
            <Icon name="x" size={16} />
          </IconButton>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 flex flex-col gap-4.5">
          <div className="grid grid-cols-2 gap-2.5">
            <DataTile label="Cantidad" icon="package">
              <span className="text-lg font-bold tabular-nums">{fmtQty(batch.cantidad)}</span>{' '}
              <span className="text-sm font-normal text-muted-foreground">{batch.unidad}</span>
            </DataTile>
            <DataTile label="Horas de trabajo" icon="clock">
              {batch.horas != null ? `${batch.horas} h` : '—'}
            </DataTile>
            <DataTile label="Responsable" icon="user">
              {resolveUser ? resolveUser(batch.responsable ?? '') : batch.responsable || '—'}
            </DataTile>
            {batch.crop && (
              <DataTile label="Cultivo de origen" icon="sprout">
                {resolveCrop?.(batch.crop) ?? muted('Cultivo no visible en esta sede')}
              </DataTile>
            )}
          </div>

          <section className="flex flex-col gap-2">
            <h3 className="tc-eyebrow">Información básica</h3>
            <div className="rounded-xl border border-border px-3.5">
              {/* Lote es read-only (generado por backend) */}
              <InfoRow
                label="Lote"
                value={
                  batch.id ? (
                    <span className="font-mono text-muted-foreground">{batch.id}</span>
                  ) : (
                    muted('Pendiente de sincronizar')
                  )
                }
              />
              <InfoRow
                label="Sede"
                value={
                  batch.facility
                    ? (resolveFacility?.(batch.facility) ?? muted('Sede no disponible'))
                    : muted('Sin sede asignada')
                }
              />
              <InfoRow label="Fecha" value={fmtDateLong(batch.fecha)} />
              <InfoRow label="Producto" value={batch.producto} />
              <InfoRow
                label="Costo de producción"
                value={batch.costo != null ? fmtCOP(batch.costo) : muted('Sin registrar')}
              />
              <InfoRow
                label="Precio de venta"
                value={
                  batch.sale_price != null ? (
                    <span>
                      {fmtCOP(batch.sale_price)}{' '}
                      <span className="text-muted-foreground font-normal">por {batch.unidad}</span>
                    </span>
                  ) : (
                    muted('Sin registrar')
                  )
                }
              />
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="tc-eyebrow">
              {`Insumos usados${batch.suppliesUsed.length > 0 ? ` (${batch.suppliesUsed.length})` : ''}`}
            </h3>
            {batch.suppliesUsed.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">Sin insumos registrados.</p>
            ) : (
              <div className="rounded-xl border border-border">
                {batch.suppliesUsed.map((s, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 border-b border-muted px-3.5 py-3 last:border-0"
                  >
                    <span className="flex size-[30px] shrink-0 items-center justify-center rounded-md bg-info-100 text-info-foreground">
                      <Icon name="package" size={15} />
                    </span>
                    <span className="flex-1 text-sm font-semibold text-foreground">{s.name}</span>
                    <span className="text-sm font-bold text-warning-foreground tabular-nums">
                      {fmtQty(s.quantity)} {s.unit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="tc-eyebrow">Notas</h3>
            <p className="rounded-xl bg-background px-3.5 py-3 text-sm leading-[1.55] text-foreground">
              {batch.notas ? (
                <span className="whitespace-pre-wrap">{batch.notas}</span>
              ) : (
                muted('Sin notas.')
              )}
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-border shrink-0 flex items-center gap-2 max-md:pb-6">
          {onDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={16} />}
              onClick={() => onDelete(batch._uuid)}
            >
              Eliminar
            </Button>
          )}
          {onEdit && (
            <Button
              variant="primary"
              className="flex-1"
              iconLeft={<Icon name="pencil" size={16} />}
              onClick={() => onEdit(batch)}
            >
              Editar lote
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
