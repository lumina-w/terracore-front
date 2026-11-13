import React, { useEffect } from 'react'
import { ModalCloseButton } from '@/components/molecules/modal-close'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { DeleteButton } from '@/components/ui/action-buttons'
import { CropTypeIcon } from '@/components/ui/crop-type-icon'
import { CycleBadge } from '@/features/cultivos/cycleModals'
import {
  CLOSE_REASON_LABEL,
  CROP_TYPE_LABEL,
  LOSS_CAUSE_LABEL,
  activeArea,
  cropDisplayName,
  fmtDay,
  fmtHa,
  lostArea,
  type Crop,
} from '@/features/cultivos/types'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function parseDate(iso: string): Date {
  return new Date(iso.slice(0, 10) + 'T12:00:00')
}

function fmtDateLong(iso: string): string {
  if (!iso) return '-'
  const d = parseDate(iso)
  if (isNaN(d.getTime())) return '-'
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** How long the crop was in the ground: until today, or until its cycle closed. */
function sownFor(iso: string, until?: string | null): string {
  if (!iso) return ''
  const planted = parseDate(iso)
  const now = until ? parseDate(until) : new Date()
  const totalMonths =
    (now.getFullYear() - planted.getFullYear()) * 12 + (now.getMonth() - planted.getMonth())
  if (totalMonths < 1) return 'menos de 1 mes'
  if (totalMonths < 12) return `${totalMonths} mes${totalMonths !== 1 ? 'es' : ''}`
  const y = Math.floor(totalMonths / 12)
  const m = totalMonths % 12
  if (m === 0) return `${y} año${y !== 1 ? 's' : ''}`
  return `${y} año${y !== 1 ? 's' : ''} y ${m} mes${m !== 1 ? 'es' : ''}`
}

function InfoTile({
  icon,
  label,
  value,
  className,
}: {
  icon: string
  label: string
  value: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col gap-1.5 rounded-xl bg-background px-3.5 py-3', className)}>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon name={icon} size={14} />
        {label}
      </span>
      <span className="text-md font-semibold text-foreground">{value}</span>
    </div>
  )
}

export interface CropDetailModalProps {
  crop: Crop
  /** Name of the crop's facility, when it has one. */
  facilityName?: string | null
  onClose: () => void
  onEdit?: (crop: Crop) => void
  onDelete?: (crop: Crop) => void
  onCloseCycle?: (crop: Crop) => void
  onReopenCycle?: (crop: Crop) => void
  onPartialLoss?: (crop: Crop) => void
}

/** Side sheet with everything about one crop, the counterpart of `AnimalDetailModal`. */
export function CropDetailModal({
  crop,
  facilityName,
  onClose,
  onEdit,
  onDelete,
  onCloseCycle,
  onReopenCycle,
}: CropDetailModalProps) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [onClose])

  const typeLabel = CROP_TYPE_LABEL[crop.type]
  const sown = sownFor(crop.planting_date, crop.closed_at)
  const closed = !!crop.close_reason
  const lost = lostArea(crop)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-6 bg-primary-900/40"
      onClick={onClose}
    >
      <aside
        className="flex max-h-[calc(100dvh-32px)] w-full animate-tc-fade-up flex-col overflow-hidden rounded-2xl bg-white shadow-xl md:max-h-[calc(100vh-48px)] md:max-w-[520px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center gap-3.5 px-4 pt-3.5 md:items-start md:px-5 md:pt-5">
          <CropTypeIcon type={crop.type} label={typeLabel} size={48} className="rounded-[14px]" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 truncate text-xl font-bold tracking-[-0.02em] text-foreground">
              {cropDisplayName(crop)}
              {crop.variety && ` · ${crop.variety}`}
            </h2>
            <span className="truncate text-xs text-muted-foreground">
              <span className="font-mono">{crop.code}</span> · {typeLabel}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 md:gap-5 md:p-5">
          <div className="self-start">
            <CycleBadge crop={crop} />
          </div>

          <div className="grid grid-cols-2 gap-2 md:gap-2.5">
            <InfoTile
              icon="map"
              label="Área sembrada"
              value={`${fmtHa(Number(crop.area_hectares))} ha`}
            />
            <InfoTile
              icon="hourglass"
              label={closed ? 'Duración del ciclo' : 'Tiempo sembrado'}
              value={sown || '-'}
            />
            {!closed && lost > 0 && (
              <InfoTile
                icon="sprout"
                label="En producción"
                value={`${fmtHa(activeArea(crop))} ha`}
              />
            )}
            {!closed && lost > 0 && (
              <InfoTile icon="cloud-hail" label="Perdido" value={`${fmtHa(lost)} ha`} />
            )}
            <InfoTile icon="sprout" label="Variedad" value={crop.variety || '-'} />
            <InfoTile icon="calendar" label="Siembra" value={fmtDateLong(crop.planting_date)} />
            <InfoTile icon="locate" label="Ubicación" value={crop.location || '-'} />
            <InfoTile icon="map-pin" label="Sede" value={facilityName || '-'} />
          </div>

          {closed && crop.close_reason && (
            <div className="flex flex-col gap-2">
              <span className="tc-eyebrow">Cierre del ciclo</span>
              <div className="flex flex-col gap-1 rounded-xl bg-background px-3.5 py-3 text-sm text-foreground">
                <span>
                  <strong>{CLOSE_REASON_LABEL[crop.close_reason]}</strong> el{' '}
                  {fmtDay(crop.closed_at)}
                  {crop.loss_cause && ` · Causa: ${LOSS_CAUSE_LABEL[crop.loss_cause]}`}
                </span>
                {crop.close_note && (
                  <span className="whitespace-pre-wrap text-muted-foreground">
                    {crop.close_note}
                  </span>
                )}
              </div>
            </div>
          )}

          {crop.partial_losses.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="tc-eyebrow">Pérdidas parciales</span>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {crop.partial_losses.map((l, i) => (
                  <li
                    key={`${l.date}-${i}`}
                    className="flex flex-col gap-0.5 rounded-xl bg-background px-3.5 py-2.5 text-sm"
                  >
                    <span className="flex justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {fmtHa(Number(l.area_hectares))} ha · {LOSS_CAUSE_LABEL[l.cause]}
                      </span>
                      <span className="text-muted-foreground">{fmtDay(l.date)}</span>
                    </span>
                    {l.note && <span className="text-muted-foreground">{l.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="tc-eyebrow">Nota</span>
            <p className="m-0 rounded-xl bg-background px-3.5 py-3 text-sm leading-[1.55] text-foreground">
              {crop.note ? (
                <span className="whitespace-pre-wrap">{crop.note}</span>
              ) : (
                <span className="italic text-muted-foreground">Sin notas</span>
              )}
            </p>
          </div>
        </div>

        {/* Footer */}
        {
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-4 pt-3 pb-7 md:px-5 md:py-4 [&>button]:flex-1">
            <ModalCloseButton onClick={onClose} />
            {!closed && onCloseCycle && (
              <Button
                variant="outline"
                iconLeft={<Icon name="flag-triangle-right" size={14} />}
                onClick={() => onCloseCycle(crop)}
              >
                Cerrar ciclo
              </Button>
            )}
            {closed && onReopenCycle && (
              <Button
                variant="outline"
                iconLeft={<Icon name="rotate-ccw" size={14} />}
                onClick={() => onReopenCycle(crop)}
              >
                Reabrir
              </Button>
            )}
            {onDelete && <DeleteButton onClick={() => onDelete(crop)} />}
            {onEdit && (
              <Button
                variant="primary"
                iconLeft={<Icon name="pencil" size={14} />}
                onClick={() => onEdit(crop)}
              >
                Editar
              </Button>
            )}
          </div>
        }
      </aside>
    </div>,
    document.body,
  )
}
