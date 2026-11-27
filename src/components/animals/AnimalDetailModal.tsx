import { useState, useEffect } from 'react'
import { ListSkeleton } from '@/components/ui/skeleton'
import {
  DetailModal,
  DetailNote,
  DetailSection,
  InfoGrid,
  InfoTile,
} from '@/components/molecules/detail-modal'
import { cn } from '@/lib/utils'
import { RowActions } from '@/components/shared/DataTable'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { toneChip } from '@/components/molecules/tones'
import { HealthBadge } from '@/components/animals/HealthBadge'
import { ExitReasonBadge } from '@/components/animals/ExitReasonBadge'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { animalAge, isExited, type Animal } from '@/features/animales/types'
import { PURPOSE_LABEL } from '@/features/produccion/catalog'
import { todayInBogota } from '@/lib/dates'
import { useActiveFacility } from '@/context/facility-context'
import { useLostInvestment } from '@/lib/animalLoss'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { LockedLine } from '@/components/shared/LockedFeature'
import {
  TIPO_EVENTO_LABEL,
  type VacunaRecord,
  type BackendVaccineRecord,
} from '@/features/salud-animal/types'
import { fromBackend } from '@/features/salud-animal/saludService'
import { isNextDoseAlert } from '@/features/salud-animal/doseStatus'
import { fetchAllPages } from '@/services/auth'
import { daysUntil, fmtCOP } from '@/features/animales/format'
import type { MoreAction } from '@/components/molecules/more-actions-menu'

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

const EVENT_ICON: Record<NonNullable<VacunaRecord['tipo']>, string> = {
  vacunacion: 'syringe',
  tratamiento: 'pill',
  revision: 'stethoscope',
  cambio_estado: 'activity',
}

function VaccineRow({
  v,
  showAlertBadge = true,
  onEdit,
  onDelete,
}: {
  v: VacunaRecord
  showAlertBadge?: boolean
  onEdit?: (v: VacunaRecord) => void
  onDelete?: (v: VacunaRecord) => void
}) {
  const tipo = v.tipo ?? 'vacunacion'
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
        <Icon name={EVENT_ICON[tipo]} size={14} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-semibold text-foreground">
          {v.vacuna || TIPO_EVENTO_LABEL[tipo]}
        </span>
        <span className="text-xs text-muted-foreground">
          {v.vacuna ? `${TIPO_EVENTO_LABEL[tipo]} · ` : ''}
          {fmtDateLong(v.aplicada)}
          {showAlertBadge && v.proxima ? ` · Próximo ${fmtDateLong(v.proxima)}` : ''}
        </span>
      </span>
      {showAlertBadge && (
        <Badge tone={overdue || urgent ? 'error' : warn ? 'warning' : 'success'} dot={false}>
          {daysLabel}
        </Badge>
      )}
      {(onEdit || onDelete) && (
        <RowActions
          edit={onEdit ? () => onEdit(v) : undefined}
          remove={onDelete ? () => onDelete(v) : undefined}
        />
      )}
    </div>
  )
}

export interface AnimalDetailModalProps {
  animal: Animal
  /** Display name of the animal's mother, when registered. */
  motherName?: string | null
  /** Display ID/code of the animal's mother, when registered. */
  motherId?: string | null
  isOpen: boolean
  onClose: () => void
  onEdit?: (animal: Animal) => void
  onDelete?: (animalId: string) => void
  /** Called when the user clicks "Ir a vacuna pendiente" (only shown for active animals with a dose overdue or due within 5 days). */
  onGoToPendingVaccine?: (vaccine: VacunaRecord) => void
  /** Called when the user clicks "Registrar vacuna" (only shown for active animals without an urgent pending vaccine). */
  onRegisterVaccine?: (animal: Animal) => void
  /** The module's other actions, under the primary "Más acciones" menu. */
  moreActions?: MoreAction[]
  /** Correct a health event of the animal. Salud animal's Historial is read only:
   * an event is edited or deleted here, from its animal. */
  onEditEvent?: (event: VacunaRecord) => void
  onDeleteEvent?: (event: VacunaRecord) => void
}

export function AnimalDetailModal({
  animal,
  motherName,
  motherId,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onGoToPendingVaccine,
  onRegisterVaccine,
  moreActions,
  onEditEvent,
  onDeleteEvent,
}: AnimalDetailModalProps) {
  const { facilities } = useActiveFacility()
  const loss = useLostInvestment(animal._uuid, animal.purchase_price)
  const sale = animal.sale_value ?? 0
  // The gain or loss of an animal is Rentabilidad, which Semilla does not include.
  const { profitability } = useModuleAccess()
  const sede = animal.facility
    ? (facilities.find((f) => f.id === animal.facility)?.name ?? 'Sede eliminada')
    : null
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

  if (!isOpen) return null

  const age = animal.nacimiento ? animalAge(animal.nacimiento, todayInBogota()) : animal.edad || '-'
  const alertVaccines = vaccines.filter((v) => isNextDoseAlert(v))
  const urgentPendingVaccine = alertVaccines
    .filter((v) => daysUntil(v.proxima) <= 5)
    .sort((a, b) => a.proxima.localeCompare(b.proxima))[0]
  const active = !isExited(animal)
  // The whole health history, newest first; the due-date badge only on doses still pending.
  const displayedVaccines = [...vaccines].sort((a, b) => b.aplicada.localeCompare(a.aplicada))
  const showVaccineSection =
    active || vacLoading || Boolean(vacError) || displayedVaccines.length > 0
  const netResult = sale - loss.total
  const actionRank = (a: MoreAction) => {
    if (a.variant === 'tertiary') return 0
    if (a.variant === 'primary' || a.variant === 'danger-solid') return 2
    return 1
  }
  const vaccineAction: MoreAction | null = !active
    ? null
    : urgentPendingVaccine && onGoToPendingVaccine
      ? {
          label: 'Ir a vacuna pendiente',
          icon: 'syringe',
          variant: 'secondary',
          onClick: () => onGoToPendingVaccine(urgentPendingVaccine),
        }
      : onRegisterVaccine
        ? {
            label: 'Agregar vacuna',
            icon: 'syringe',
            variant: 'secondary',
            onClick: () => onRegisterVaccine(animal),
          }
        : null
  const resolvedMoreActions: MoreAction[] = [
    ...(vaccineAction ? [vaccineAction] : []),
    ...(moreActions ?? []),
  ].sort((a, b) => actionRank(a) - actionRank(b))
  const meta = [
    animal.id,
    [animal.tipo, animal.especie, animal.raza].filter(Boolean).join(' '),
    animal.sexo,
  ]
    .filter(Boolean)
    .join(' · ')
  const finalidad =
    (animal.finalidades ?? [])
      .map((p) => PURPOSE_LABEL[p as keyof typeof PURPOSE_LABEL] ?? p)
      .join(', ') || '-'
  const locationParts = [animal.ubicacion, sede].filter(Boolean)
  const locationText = locationParts.length > 0 ? locationParts.join(' · ') : 'Sin ubicación'
  const resolvedMother = motherName?.trim() || null
  const resolvedMotherId = motherId?.trim() || null

  return (
    <DetailModal
      icon={<AnimalTypeIcon tipo={animal.tipo} size={48} className="rounded-[14px]" />}
      title={animal.nombre}
      meta={meta}
      badge={
        animal.exit_reason ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <ExitReasonBadge value={animal.exit_reason} prefix="Baja: " />
            {animal.exited_at && (
              <span className="font-mono text-xs text-muted-foreground">
                {fmtDateLong(animal.exited_at)}
              </span>
            )}
          </span>
        ) : (
          <HealthBadge value={animal.salud} />
        )
      }
      onClose={onClose}
      onDelete={onDelete ? () => onDelete(animal._uuid) : undefined}
      onEdit={onEdit ? () => onEdit(animal) : undefined}
      moreActions={resolvedMoreActions.length > 0 ? resolvedMoreActions : undefined}
    >
      {animal.exit_reason && (
        <div
          className={cn(
            'flex flex-col gap-2.5 rounded-xl border px-3.5 py-3 text-sm',
            profitability
              ? netResult > 0
                ? 'border-success-300 bg-success-100/50'
                : 'border-warning-300 bg-warning-100/50'
              : 'border-border bg-background/60',
          )}
        >
          <span className="tc-eyebrow">Balance de la baja</span>
          {profitability && (
            <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
              <span
                className={cn(
                  'text-sm font-semibold',
                  netResult > 0 ? 'text-success-foreground' : 'text-warning-foreground',
                )}
              >
                {netResult > 0 ? 'Ganancia:' : 'Pérdida:'}
              </span>
              <span
                className={cn(
                  'text-xl font-bold tracking-[-0.02em]',
                  netResult > 0 ? 'text-success-foreground' : 'text-warning-foreground',
                )}
              >
                {fmtCOP(Math.abs(netResult))}
              </span>
            </div>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
            <span>
              Venta: <span className="font-bold text-success-foreground">+ {fmtCOP(sale)}</span>
            </span>
            <span>
              Compra:{' '}
              <span className="font-bold text-warning-foreground">− {fmtCOP(loss.purchase)}</span>
            </span>
            <span>
              Sanidad:{' '}
              <span className="font-bold text-warning-foreground">− {fmtCOP(loss.health)}</span>
            </span>
          </div>
          {!profitability && (
            <LockedLine text="Con Profesional ves la ganancia o pérdida de cada animal." />
          )}
          {animal.exit_note && (
            <p className="m-0 border-t border-border/60 pt-2 whitespace-pre-wrap text-foreground">
              {animal.exit_note}
            </p>
          )}
        </div>
      )}

      {/* Essential operational summary for the animal. */}
      <InfoGrid>
        <InfoTile icon="weight" label="Peso" value={animal.peso ? `${animal.peso} kg` : '-'} />
        <InfoTile icon="cake" label="Edad" value={age || '-'} />
        <InfoTile icon="target" label="Finalidad" value={finalidad} />
        <InfoTile icon="map-pin" label="Ubicación y sede" value={locationText} />
        {!active && animal.health_before_exit && (
          <InfoTile icon="heart-pulse" label="Salud previa" value={animal.health_before_exit} />
        )}
        {!active && (
          <InfoTile
            icon="calendar"
            label="Ingreso al hato"
            value={animal.acquired_at ? fmtDateLong(animal.acquired_at) : '-'}
          />
        )}
        {resolvedMother && (
          <InfoTile
            icon="heart"
            label="Madre / ID"
            value={
              <span className="flex flex-col">
                <span>{resolvedMother}</span>
                {resolvedMotherId && (
                  <span className="font-mono text-xs font-normal text-muted-foreground">
                    {resolvedMotherId}
                  </span>
                )}
              </span>
            }
          />
        )}
        {active && (
          <InfoTile
            icon="wallet"
            label="Inversión"
            value={
              <span className="flex flex-col">
                <span className="tabular-nums">{fmtCOP(loss.total)}</span>
                {loss.health > 0 && (
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">
                    Compra {fmtCOP(loss.purchase)} · Sanidad {fmtCOP(loss.health)}
                  </span>
                )}
              </span>
            }
          />
        )}
        {!resolvedMother && (
          <InfoTile
            icon="file-text"
            label="Notas"
            value={
              animal.note ? (
                <span className="whitespace-pre-wrap text-sm font-normal leading-[1.45]">
                  {animal.note}
                </span>
              ) : (
                <span className="text-sm font-normal italic text-muted-foreground">Sin notas</span>
              )
            }
          />
        )}
      </InfoGrid>

      {showVaccineSection && (
        <DetailSection
          title={
            <>
              Historial sanitario
              {!vacLoading && displayedVaccines.length > 0 && ` (${displayedVaccines.length})`}
            </>
          }
        >
          {vacLoading && <ListSkeleton rows={2} label="Cargando vacunas…" />}
          {!vacLoading && vacError && (
            <p className="text-sm text-destructive-900">Error al cargar: {vacError}</p>
          )}
          {!vacLoading && !vacError && displayedVaccines.length === 0 && (
            <p className="text-sm text-muted-foreground">Sin eventos de salud registrados.</p>
          )}
          {!vacLoading && !vacError && displayedVaccines.length > 0 && (
            <div
              className={cn(
                'flex flex-col rounded-xl border border-border',
                displayedVaccines.length > 5 && 'max-h-[260px] overflow-y-auto',
              )}
            >
              {displayedVaccines.map((v) => (
                <VaccineRow
                  key={v._uuid}
                  v={v}
                  showAlertBadge={active && isNextDoseAlert(v)}
                  onEdit={onEditEvent}
                  onDelete={onDeleteEvent}
                />
              ))}
            </div>
          )}
        </DetailSection>
      )}

      {resolvedMother && <DetailNote note={animal.note} title="Notas" />}
    </DetailModal>
  )
}
