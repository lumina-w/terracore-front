import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'
import { Icon } from '@/components/ui/icon'
import { Button } from '@/components/ui/button'
import type { Animal } from '@/features/animales/types'
import type { VacunaRecord, BackendVaccineRecord } from '@/features/salud-animal/types'
import { fromBackend } from '@/features/salud-animal/saludService'
import { fetchAllPages } from '@/services/auth'

const TIPO_ICON: Record<Animal['tipo'], { icon: string; bg: string; color: string }> = {
  Bovino: { icon: 'beef', bg: 'bg-warning-100', color: 'text-warning-foreground' },
  Porcino: { icon: 'paw-print', bg: 'bg-pink-100', color: 'text-pink-700' },
  Ovino: { icon: 'paw-print', bg: 'bg-sky-100', color: 'text-sky-700' },
  Caprino: { icon: 'paw-print', bg: 'bg-stone-100', color: 'text-stone-700' },
  Equino: { icon: 'paw-print', bg: 'bg-amber-100', color: 'text-amber-700' },
  Avícola: { icon: 'bird', bg: 'bg-orange-100', color: 'text-orange-700' },
  Otro: { icon: 'paw-print', bg: 'bg-muted', color: 'text-muted-foreground' },
}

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
  return v != null ? `$${Number(v).toLocaleString('es-CO')}` : '—'
}

function HealthBadge({ value }: { value: Animal['salud'] }) {
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap',
        value === 'Saludable' && 'bg-success-100 text-success-foreground border-success-300',
        value === 'Enfermo' && 'bg-warning-100 text-warning-foreground border-warning-300',
        value === 'En tratamiento' && 'bg-orange-100 text-orange-700 border-orange-300',
        value === 'Cuarentena' && 'bg-blue-100 text-blue-700 border-blue-300',
        value === 'Fallecido' && 'bg-destructive-100 text-destructive-900 border-destructive-300',
      )}
    >
      {value}
    </span>
  )
}

function Accordion({
  title,
  badge,
  defaultOpen,
  children,
}: {
  title: string
  badge?: number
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
        <span className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          {title}
          {badge != null && (
            <span className="text-xs font-medium text-muted-foreground">({badge})</span>
          )}
        </span>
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
      <span className="text-muted-foreground w-28 shrink-0">{label}</span>
      <span className="text-foreground font-medium flex-1">{value}</span>
    </div>
  )
}

function VaccineRow({ v }: { v: VacunaRecord }) {
  const days = daysUntil(v.proxima)
  const overdue = days < 0
  const urgent = !overdue && days < 5
  const warn = !overdue && days >= 5 && days < 15
  const daysLabel = overdue
    ? `vencida hace ${Math.abs(days)} día${Math.abs(days) !== 1 ? 's' : ''}`
    : days === 0
      ? 'hoy'
      : `${days} día${days !== 1 ? 's' : ''}`

  return (
    <div className="py-2 border-b border-border last:border-0">
      <p className="text-sm font-medium text-foreground">
        {v.vacuna}
        <span className="text-muted-foreground font-normal"> · {fmtDateLong(v.aplicada)}</span>
      </p>
      <p
        className={cn(
          'text-xs mt-0.5',
          overdue || urgent ? 'text-red-600' : warn ? 'text-amber-600' : 'text-green-700',
        )}
      >
        Próximo: {fmtDateLong(v.proxima)} ({daysLabel})
      </p>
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

  const tipoIcon = TIPO_ICON[animal.tipo] ?? TIPO_ICON.Otro
  const age = relativeAge(animal.nacimiento)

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
            <div
              className={cn(
                'w-10 h-10 rounded-lg flex items-center justify-center shrink-0',
                tipoIcon.bg,
              )}
            >
              <Icon name={tipoIcon.icon} size={20} strokeWidth={1.75} className={tipoIcon.color} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide font-mono">
                {animal.id}
              </p>
              <h2 className="text-lg font-bold text-foreground tracking-tight truncate leading-tight">
                {animal.nombre}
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
            <InfoRow label="Tipo" value={animal.tipo} />
            <InfoRow label="Raza" value={animal.raza || '—'} />
            <InfoRow label="Peso" value={animal.peso ? `${animal.peso} kg` : '—'} />
            <InfoRow label="Salud" value={<HealthBadge value={animal.salud} />} />
            <InfoRow label="Ubicación" value={animal.ubicacion || '—'} />
            <InfoRow label="Precio adq." value={fmtCOP(animal.purchase_price)} />
            <InfoRow
              label="Notas"
              value={
                animal.note ? (
                  <span className="whitespace-pre-wrap">{animal.note}</span>
                ) : (
                  <span className="text-muted-foreground italic font-normal">Sin notas</span>
                )
              }
            />
            <InfoRow
              label="Fecha nac."
              value={
                animal.nacimiento ? (
                  <span>
                    {fmtDateLong(animal.nacimiento)}
                    {age && (
                      <span className="text-muted-foreground font-normal ml-1.5">({age})</span>
                    )}
                  </span>
                ) : (
                  '—'
                )
              }
            />
          </Accordion>

          {(() => {
            const alertVaccines = vaccines.filter((v) => daysUntil(v.proxima) <= 30)
            return (
              <Accordion
                title="Salud Animal"
                badge={vacLoading ? undefined : alertVaccines.length || undefined}
                defaultOpen
              >
                {vacLoading && <p className="text-sm text-muted-foreground">Cargando vacunas…</p>}
                {!vacLoading && vacError && (
                  <p className="text-sm text-destructive">Error al cargar: {vacError}</p>
                )}
                {!vacLoading && !vacError && alertVaccines.length === 0 && (
                  <p className="text-sm text-muted-foreground">Sin vacunas próximas o vencidas.</p>
                )}
                {!vacLoading && !vacError && alertVaccines.length > 0 && (
                  <div
                    className={cn(alertVaccines.length > 5 && 'max-h-[260px] overflow-y-auto pr-1')}
                  >
                    {alertVaccines.map((v) => (
                      <VaccineRow key={v._uuid} v={v} />
                    ))}
                  </div>
                )}
              </Accordion>
            )
          })()}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-muted shrink-0 flex items-center justify-end gap-2.5">
          {actions}
          {onEdit && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              onClick={() => onEdit(animal)}
            >
              Editar
            </Button>
          )}
          {onDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              onClick={() => onDelete(animal._uuid)}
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
