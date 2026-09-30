import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import type { LoteProd } from './types'
import { fmtCOP } from './numbers'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function fmtDateLong(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso + 'T12:00:00')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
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
            <div className="w-10 h-10 rounded-lg bg-success-100 flex items-center justify-center shrink-0">
              <Icon
                name="layers"
                size={20}
                strokeWidth={1.75}
                className="text-success-foreground"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide font-mono">
                {batch.id || 'Sin código aún'}
              </p>
              <h2 className="text-lg font-bold text-foreground tracking-tight truncate leading-tight">
                {batch.producto}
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

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-5 py-4 flex flex-col gap-3">
          <Accordion title="Información Básica" defaultOpen>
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
            {batch.crop && (
              <InfoRow
                label="Cultivo"
                value={resolveCrop?.(batch.crop) ?? muted('Cultivo no visible en esta sede')}
              />
            )}
            <InfoRow
              label="Cantidad"
              value={
                <span>
                  {batch.cantidad}{' '}
                  <span className="text-muted-foreground font-normal">{batch.unidad}</span>
                </span>
              }
            />
            <InfoRow
              label="Responsable"
              value={resolveUser ? resolveUser(batch.responsable ?? '') : batch.responsable || '—'}
            />
            <InfoRow
              label="Horas trabajadas"
              value={batch.horas != null ? `${batch.horas} h` : '—'}
            />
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
            <InfoRow
              label="Notas"
              value={
                batch.notas ? (
                  <span className="whitespace-pre-wrap">{batch.notas}</span>
                ) : (
                  <span className="text-muted-foreground italic font-normal">Sin notas.</span>
                )
              }
            />
          </Accordion>

          <Accordion
            title={`Insumos Usados${batch.suppliesUsed.length > 0 ? ` (${batch.suppliesUsed.length})` : ''}`}
            defaultOpen
          >
            {batch.suppliesUsed.length === 0 ? (
              <p className="text-sm text-muted-foreground italic">Sin insumos registrados.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-muted-foreground font-medium pb-2 pr-3">
                      Nombre
                    </th>
                    <th className="text-right text-muted-foreground font-medium pb-2 pr-3">
                      Cantidad
                    </th>
                    <th className="text-left text-muted-foreground font-medium pb-2">Unidad</th>
                  </tr>
                </thead>
                <tbody>
                  {batch.suppliesUsed.map((s, i) => (
                    <tr key={i} className="border-b border-border/50 last:border-0">
                      <td className="py-1.5 pr-3 text-foreground">{s.name}</td>
                      <td className="py-1.5 pr-3 text-right text-foreground font-medium">
                        {s.quantity}
                      </td>
                      <td className="py-1.5 text-muted-foreground">{s.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Accordion>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-muted shrink-0 flex items-center justify-end gap-2.5">
          {onEdit && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => onEdit(batch)}
            >
              Editar
            </Button>
          )}
          {onDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              onClick={() => onDelete(batch._uuid)}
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
