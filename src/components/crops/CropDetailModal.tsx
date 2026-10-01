import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/icon-button'
import {
  CROP_STATUS_LABEL,
  CROP_STATUS_TONE,
  CROP_TYPE_LABEL,
  fmtHa,
  type Crop,
} from '@/features/cultivos/types'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function parseDate(iso: string): Date {
  return new Date(iso.slice(0, 10) + 'T12:00:00')
}

function fmtDateLong(iso: string): string {
  if (!iso) return '—'
  const d = parseDate(iso)
  if (isNaN(d.getTime())) return '—'
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** How long ago the crop was planted: "3 meses", "1 año y 2 meses". */
function sownFor(iso: string): string {
  if (!iso) return ''
  const planted = parseDate(iso)
  const now = new Date()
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
}

/** Side sheet with everything about one crop, the counterpart of `AnimalDetailModal`. */
export function CropDetailModal({
  crop,
  facilityName,
  onClose,
  onEdit,
  onDelete,
}: CropDetailModalProps) {
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [onClose])

  const typeLabel = CROP_TYPE_LABEL[crop.type]
  const sown = sownFor(crop.planting_date)

  return createPortal(
    <div className="fixed inset-0 z-50 bg-primary-900/40" onClick={onClose}>
      <aside
        className="fixed inset-x-0 top-[120px] bottom-0 flex animate-tc-fade-up flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:w-[440px] md:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mt-2.5 h-1 w-10 shrink-0 self-center rounded-pill bg-border md:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-center gap-3.5 px-4 pt-3.5 md:items-start md:px-5 md:pt-5">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-primary text-base font-bold text-white md:size-13">
            {typeLabel.slice(0, 2).toUpperCase()}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 truncate text-xl font-bold tracking-[-0.02em] text-foreground">
              {typeLabel}
              {crop.variety && ` · ${crop.variety}`}
            </h2>
            <span className="truncate font-mono text-xs text-muted-foreground">{crop.code}</span>
          </div>
          <IconButton
            aria-label="Cerrar"
            onClick={onClose}
            className="max-md:size-11 max-md:rounded-xl"
          >
            <Icon name="x" size={16} />
          </IconButton>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 md:gap-5 md:p-5">
          <div className="self-start">
            <Badge tone={CROP_STATUS_TONE[crop.status]}>{CROP_STATUS_LABEL[crop.status]}</Badge>
          </div>

          <div className="grid grid-cols-2 gap-2 md:gap-2.5">
            <InfoTile icon="map" label="Área" value={`${fmtHa(Number(crop.area_hectares))} ha`} />
            <InfoTile icon="hourglass" label="Tiempo sembrado" value={sown || '—'} />
            <InfoTile icon="sprout" label="Variedad" value={crop.variety || '—'} />
            <InfoTile icon="calendar" label="Siembra" value={fmtDateLong(crop.planting_date)} />
            <InfoTile
              icon="map-pin"
              label="Sede"
              value={facilityName || '—'}
              className="col-span-2"
            />
          </div>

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
        {(onEdit || onDelete) && (
          <div className="flex shrink-0 gap-2 border-t border-border px-4 pt-3 pb-7 md:px-5 md:py-4 [&>button]:flex-1">
            {onDelete && (
              <Button
                variant="danger"
                iconLeft={<Icon name="trash-2" size={14} />}
                onClick={() => onDelete(crop)}
              >
                Eliminar
              </Button>
            )}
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
        )}
      </aside>
    </div>,
    document.body,
  )
}
