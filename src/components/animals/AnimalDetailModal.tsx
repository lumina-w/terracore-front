import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/icon-button'
import { toneChip } from '@/components/molecules/tones'
import { HealthBadge } from '@/components/animals/HealthBadge'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { EXIT_REASON_LABEL, type Animal } from '@/features/animales/types'
import { useActiveFacility } from '@/context/facility-context'
import { useLostInvestment } from '@/lib/animalLoss'
import type { VacunaRecord, BackendVaccineRecord } from '@/features/salud-animal/types'
import { fromBackend } from '@/features/salud-animal/saludService'
import { fetchAllPages } from '@/services/auth'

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

function relativeAge(iso: string): string {
  if (!iso) return ''
  const birth = parseDate(iso)
  const now = new Date()
  const totalMonths =
    (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth())
  if (totalMonths < 1) return 'recién nacido'
  if (totalMonths < 12) return `${totalMonths} mes${totalMonths !== 1 ? 'es' : ''}`
  const y = Math.floor(totalMonths / 12)
  const m = totalMonths % 12
  if (m === 0) return `${y} año${y !== 1 ? 's' : ''}`
  return `${y} año${y !== 1 ? 's' : ''} y ${m} mes${m !== 1 ? 'es' : ''}`
}

function daysUntil(iso: string): number {
  const d = parseDate(iso)
  const now = new Date()
  now.setHours(12, 0, 0, 0)
  return Math.round((d.getTime() - now.getTime()) / 86400000)
}

function fmtCOP(v?: number | null): string {
  return v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-'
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

function VaccineRow({ v }: { v: VacunaRecord }) {
  const days = daysUntil(v.proxima)
  const overdue = days < 0
  const urgent = !overdue && days < 5
  const warn = !overdue && days >= 5 && days < 15
  const daysLabel = overdue
    ? `Vencida hace ${Math.abs(days)} día${Math.abs(days) !== 1 ? 's' : ''}`
    : days === 0
      ? 'Hoy'
      : `En ${days} día${days !== 1 ? 's' : ''}`

  return (
    <div className="flex items-center gap-3 border-b border-muted px-3.5 py-3 last:border-0">
      <span
        className={cn(
          'flex size-[30px] shrink-0 items-center justify-center rounded-lg',
          toneChip.primary,
        )}
      >
        <Icon name="syringe" size={14} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-semibold text-foreground">{v.vacuna}</span>
        <span className="text-xs text-muted-foreground">
          Aplicada {fmtDateLong(v.aplicada)} · Próximo {fmtDateLong(v.proxima)}
        </span>
      </span>
      <Badge tone={overdue || urgent ? 'error' : warn ? 'warning' : 'success'} dot={false}>
        {daysLabel}
      </Badge>
    </div>
  )
}

export interface AnimalDetailModalProps {
  animal: Animal
  isOpen: boolean
  onClose: () => void
  onEdit?: (animal: Animal) => void
  onDelete?: (animalId: string) => void
  actions?: React.ReactNode
}

export function AnimalDetailModal({
  animal,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  actions,
}: AnimalDetailModalProps) {
  const { facilities } = useActiveFacility()
  const loss = useLostInvestment(animal._uuid, animal.purchase_price)
  const sale = animal.sale_value ?? 0
  const sede = animal.facility
    ? (facilities.find((f) => f.id === animal.facility)?.name ?? 'Sede eliminada')
    : 'Sin sede'
  const [vaccines, setVaccines] = useState<VacunaRecord[]>([])
  const [vacLoading, setVacLoading] = useState(false)
  const [vacError, setVacError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !animal._uuid) return
    setVacLoading(true)
    setVacError(null)
    setVaccines([])
    fetchAllPages<BackendVaccineRecord>(
      `/api/v1/health/vaccines/?animal_id=${encodeURIComponent(animal._uuid)}&page_size=200`,
    )
      .then((raw) => {
        setVaccines(raw.filter((v) => String(v.animal) === String(animal._uuid)).map(fromBackend))
      })
      .catch((e) => setVacError(e instanceof Error ? e.message : 'Error'))
      .finally(() => setVacLoading(false))
  }, [isOpen, animal._uuid])

  useEffect(() => {
    if (!isOpen) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onEsc)
    return () => document.removeEventListener('keydown', onEsc)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const age = relativeAge(animal.nacimiento)
  const alertVaccines = vaccines.filter((v) => daysUntil(v.proxima) <= 30)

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
          <AnimalTypeIcon tipo={animal.tipo} size={48} className="rounded-[14px]" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="m-0 truncate text-xl font-bold tracking-[-0.02em] text-foreground">
              {animal.nombre}
            </h2>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate font-mono text-xs text-muted-foreground">
                {animal.id} · {animal.tipo} {animal.raza}
              </span>
              <HealthBadge value={animal.salud} />
            </span>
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
          {animal.exit_reason && (
            <div className="flex flex-col gap-1 rounded-xl border border-border px-3.5 py-3 text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-foreground">
                <Icon name="log-out" size={14} />
                Dado de baja: {EXIT_REASON_LABEL[animal.exit_reason]}
              </span>
              <span className="text-muted-foreground">
                {animal.exited_at && <>El {fmtDateLong(animal.exited_at)}</>}
                {animal.exit_reason === 'venta' && animal.sale_value != null && (
                  <> · Vendido por {fmtCOP(animal.sale_value)}</>
                )}
              </span>
              <span
                className={cn(
                  'flex flex-col gap-0.5',
                  sale - loss.total > 0 ? 'text-success-foreground' : 'text-destructive-900',
                )}
              >
                <span className="font-semibold">
                  {sale - loss.total > 0 ? 'Ganancia' : 'Pérdida'}:{' '}
                  {fmtCOP(Math.abs(sale - loss.total))}
                </span>
                <ul className="m-0 list-disc pl-4 text-xs tabular-nums">
                  <li>Venta: + {fmtCOP(sale)}</li>
                  <li>Compra: − {fmtCOP(loss.purchase)}</li>
                  <li>Sanidad: − {fmtCOP(loss.health)}</li>
                </ul>
              </span>
              {animal.exit_note && (
                <span className="whitespace-pre-wrap text-foreground">{animal.exit_note}</span>
              )}
            </div>
          )}

          {/* What the table shows, plus where the animal lives and when it came in. */}
          <div className="grid grid-cols-2 gap-2 md:gap-2.5">
            <InfoTile icon="weight" label="Peso" value={animal.peso ? `${animal.peso} kg` : '-'} />
            <InfoTile icon="cake" label="Edad" value={age || '-'} />
            <InfoTile icon="calendar" label="Nacimiento" value={fmtDateLong(animal.nacimiento)} />
            <InfoTile
              icon="calendar-plus"
              label="Ingreso al hato"
              value={fmtDateLong(animal.acquired_at ?? '')}
            />
            <InfoTile icon="warehouse" label="Sede" value={sede} />
            <InfoTile
              icon="map-pin"
              label="Ubicación"
              value={animal.ubicacion || 'Sin ubicación'}
            />
            <InfoTile
              icon="wallet"
              label="Precio adq."
              value={fmtCOP(animal.purchase_price)}
              className="col-span-2"
            />
          </div>

          <div className="flex flex-col gap-2.5">
            <span className="tc-eyebrow">
              Historial sanitario
              {!vacLoading && alertVaccines.length > 0 && ` (${alertVaccines.length})`}
            </span>
            {vacLoading && <p className="text-sm text-muted-foreground">Cargando vacunas…</p>}
            {!vacLoading && vacError && (
              <p className="text-sm text-destructive-900">Error al cargar: {vacError}</p>
            )}
            {!vacLoading && !vacError && alertVaccines.length === 0 && (
              <p className="text-sm text-muted-foreground">Sin vacunas próximas o vencidas.</p>
            )}
            {!vacLoading && !vacError && alertVaccines.length > 0 && (
              <div
                className={cn(
                  'flex flex-col rounded-xl border border-border',
                  alertVaccines.length > 5 && 'max-h-[260px] overflow-y-auto',
                )}
              >
                {alertVaccines.map((v) => (
                  <VaccineRow key={v._uuid} v={v} />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="tc-eyebrow">Nota</span>
            <p className="m-0 rounded-xl bg-background px-3.5 py-3 text-sm leading-[1.55] text-foreground">
              {animal.note ? (
                <span className="whitespace-pre-wrap">{animal.note}</span>
              ) : (
                <span className="italic text-muted-foreground">Sin notas</span>
              )}
            </p>
          </div>
        </div>

        {/* Footer */}
        {(actions || onEdit || onDelete) && (
          <div className="flex shrink-0 gap-2 border-t border-border px-4 pt-3 pb-7 md:px-5 md:py-4 [&>button]:flex-1">
            {actions}
            {onDelete && (
              <Button
                variant="danger"
                iconLeft={<Icon name="trash-2" size={14} />}
                onClick={() => onDelete(animal._uuid)}
              >
                Eliminar
              </Button>
            )}
            {onEdit && (
              <Button
                variant="primary"
                iconLeft={<Icon name="pencil" size={14} />}
                onClick={() => onEdit(animal)}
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
