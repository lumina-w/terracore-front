import { isMissing } from '@/lib/requiredFields'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { ListSkeleton, PageSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS, type FacilityLock } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { ModalOverlay } from '@/components/molecules/modal-shell'
import { VacunasImportModal } from '@/features/salud-animal/saludImport'
import { VAC_FIELD_ORDER, type VacFieldKey } from '@/features/salud-animal/importSpecs'
import { orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { CreatedAtValue } from '@/components/molecules/created-at-field'
import { NotesInput } from '@/components/molecules/form-modal'
import { DOSE_UNITS as UNIDADES } from '@/features/salud-animal/types'
import { todayInBogota } from '@/lib/dates'
import { QTY_DECIMALS, fmtQty, quantityFromClean } from '@/lib/quantity'
import {
  NEXT_DOSE_LABEL,
  isNextDoseAlert,
  isNextDoseDueWithin,
  isNextDoseExpired,
  localToday,
  nextDoseState,
  type NextDoseState,
} from '@/features/salud-animal/doseStatus'
import { buildAnimalSummary } from '@/features/salud-animal/animalSummary'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { HealthSummaryCards } from '@/components/SaludAnimal/HealthSummaryCards'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { NumberInput } from '@/components/ui/number-input'
import { Input } from '@/components/ui/input'
import { createPortal } from 'react-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Pagination } from '@/components/shared/Pagination'
import { Button } from '@/components/ui/button'
import { CancelButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { EmptyState } from '@/components/molecules/empty-state'
import { PageHeader } from '@/components/molecules/page-header'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { SearchField } from '@/components/molecules/search-field'
import { CustomSelect, DatePickerInput, TimePickerInput } from '@/components/shared/form-fields'
import { cn } from '@/lib/utils'
import type { VacunaRecord, AnimalSimple, TipoEvento } from '@/features/salud-animal/types'
import { TIPO_EVENTO_LABEL } from '@/features/salud-animal/types'
import type { Usuario } from '@/features/usuarios/types'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import { useActiveFacility } from '@/context/facility-context'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { fromBackend as animalFromRow } from '@/features/animales/animalesService'
import type { BackendAnimal } from '@/features/animales/types'
import {
  col,
  notesCol,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import {
  ActionsCell,
  ColumnHeads,
  CreatedAtCell,
  DataHead,
  DataRow,
  DateCell,
  DataTable,
  MoneyCell,
  NameCell,
  NoteCell,
  QtyCell,
  RowActions,
  TD,
} from '@/components/shared/DataTable'
import { usePagination } from '@/hooks/usePagination'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { fetchWithAuth } from '@/services/auth'
import {
  supplyDecreasedOf,
  doseStockDiscount,
  importVacunas,
  type VacunaImportRow,
  vacunasToCSV,
} from '@/features/salud-animal/saludService'
import { parseISO, fmtDateTime } from '@/features/salud-animal/dates'
import type { SupplyDecreased } from '@/features/salud-animal/types'
import type { Insumo } from '@/features/insumos/types'
import { useRole } from '@/hooks/useRole'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AnimalDetailModal } from '@/components/animals/AnimalDetailModal'
import { CalendarioVacunaciones } from '@/components/SaludAnimal/CalendarioVacunaciones'
import { ModuleActions } from '@/components/molecules/module-actions'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { triggerDownload } from '@/lib/csv'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ExportConfirmModal } from '@/components/ExportConfirmModal'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useModalHistory } from '@/hooks/useModalHistory'
import { useOpenOnArrival } from '@/hooks/useReturnTo'

// ── Helpers (auth) ────────────────────────────────────────────────────────
function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

// ── Types ──────────────────────────────────────────────────────────────────
type Resultado = 'exitoso' | 'reacción' | 'pendiente'
type Tab = 'alertas' | 'historial' | 'por-animal'

type ModalState =
  // `fromDose`: the record whose pending next dose this one applies.
  | { kind: 'new'; animalId?: string; fromDose?: VacunaRecord }
  | { kind: 'edit'; row: VacunaRecord }
  | { kind: 'delete'; row: VacunaRecord }
  | { kind: 'import' }

// ── Constants ─────────────────────────────────────────────────────────────

/** Outcome of the applied dose. A legacy 'pendiente' record keeps showing it, but is not offered. */
const RESULTADOS: Resultado[] = ['exitoso', 'reacción']

// ── Helpers ───────────────────────────────────────────────────────────────
function fmtDate(iso: string): string {
  if (!iso || iso === '-') return '-'
  const d = parseISO(iso)
  if (!d) return '-'
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

// Vacunación and Revisión are feminine, Tratamiento and Cambio de estado masculine.
function eventParticiple(label: string, stem: string): string {
  return /ción$|sión$/.test(label) ? `${stem}a` : `${stem}o`
}

function eventCreatedMessage(
  label: string,
  animalName: string,
  discounts: (SupplyDecreased | null)[],
  insumos: Insumo[],
): string {
  const base = `${label} de ${animalName} ${eventParticiple(label, 'registrad')}`
  const parts = discounts
    .filter((d): d is SupplyDecreased => d !== null)
    .map((d) => {
      const unit = d.unit ?? insumos.find((i) => i._uuid === d.supply_id)?.unidad
      const qty = (n: number) => (unit ? `${fmtQty(n)} ${unit}` : fmtQty(n))
      return `Se descontaron ${qty(d.quantity_decreased)} de ${d.supply_name}; quedan ${qty(d.remaining)}.`
    })
  return parts.length ? `${base}. ${parts.join(' ')}` : base
}

function fmtShort(iso: string): string {
  const dt = parseISO(iso)
  if (!dt) return '-'
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  return `${dt.getDate()} ${meses[dt.getMonth()]}`
}

function daysBetween(iso: string): number | null {
  const dt = parseISO(iso)
  if (!dt) return null
  return Math.round((dt.getTime() - new Date(localToday() + 'T00:00:00').getTime()) / 86_400_000)
}

type RelDays =
  | { kind: 'overdue'; text: string; days: number }
  | { kind: 'today'; text: string; days: 0 }
  | { kind: 'tomorrow'; text: string; days: 1 }
  | { kind: 'future'; text: string; days: number }

function relDays(iso: string): RelDays | null {
  const d = daysBetween(iso)
  if (d === null) return null
  if (d < 0)
    return {
      kind: 'overdue',
      text: `Venció hace ${-d} día${-d === 1 ? '' : 's'}`,
      days: d,
    }
  if (d === 0) return { kind: 'today', text: 'Hoy', days: 0 }
  if (d === 1) return { kind: 'tomorrow', text: 'Mañana', days: 1 }
  return { kind: 'future', text: `En ${d} días`, days: d }
}

function animalById(id: string, animals: AnimalSimple[]): AnimalSimple {
  return (
    animals.find((a) => a._uuid === id) ?? {
      _uuid: id,
      id: '-',
      nombre: '-',
      especie: '-',
      raza: '-',
      estado: '-',
    }
  )
}

function nextId(records: VacunaRecord[]): string {
  const nums = records.map((r) => parseInt(r.id.replace('VAC-', ''), 10)).filter((n) => !isNaN(n))
  const next = nums.length > 0 ? Math.max(...nums) + 1 : 1
  return `VAC-${String(next).padStart(3, '0')}`
}

const RESULT_LABEL: Record<string, string> = {
  exitoso: 'Exitoso',
  reacción: 'Reacción adversa',
  pendiente: 'Pendiente',
}
const NEXT_DOSE_TONE: Record<NextDoseState, 'success' | 'error' | 'warning' | 'neutral'> = {
  aplicada: 'success',
  vencida: 'error',
  'por-vencer': 'warning',
  pendiente: 'neutral',
  'sin-fecha': 'neutral',
}

/** Two independent statuses: the applied dose (its result) and the next dose. */
/** The one chip of the Historial table: the kind of health event. */
const TIPO_EVENTO_TONE: Record<TipoEvento, 'info' | 'warning' | 'brand' | 'pending'> = {
  vacunacion: 'brand',
  tratamiento: 'warning',
  revision: 'info',
  cambio_estado: 'pending',
}

function NextDoseBadge({ r }: { r: VacunaRecord }) {
  const state = nextDoseState(r)
  return <Badge tone={NEXT_DOSE_TONE[state]}>{NEXT_DOSE_LABEL[state]}</Badge>
}

// ── AlertasTab ────────────────────────────────────────────────────────────
type AlertRow = VacunaRecord & { rel: RelDays }

function VacunaAlertRow({
  row,
  kind,
  animals,
  onDetail,
  onEdit,
  canWrite,
}: {
  row: AlertRow
  kind: 'overdue' | 'upcoming'
  animals: AnimalSimple[]
  onDetail: (a: AnimalSimple) => void
  onEdit?: (r: VacunaRecord) => void
  canWrite?: boolean
}) {
  const a = animalById(row.animalId, animals)
  const soon = row.rel.kind === 'today' || row.rel.kind === 'tomorrow'
  const tone = kind === 'overdue' ? 'error' : soon ? 'warning' : 'info'
  const chipCls =
    kind === 'overdue'
      ? 'bg-destructive-100 text-destructive-900'
      : soon
        ? 'bg-warning-100 text-warning-foreground'
        : 'bg-info-100 text-info-foreground'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-muted px-4 py-3.5 last:border-b-0 md:px-5">
      <span
        className={cn('flex size-10 shrink-0 items-center justify-center rounded-[11px]', chipCls)}
      >
        <Icon name="syringe" size={18} />
      </span>
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
        <span className="text-md font-semibold text-foreground">{row.vacuna}</span>
        <span className="text-xs text-muted-foreground">
          {a.nombre} · <span className="font-mono">{a.id}</span> · Fecha de refuerzo{' '}
          {fmtShort(row.proxima)}
        </span>
      </span>
      <Badge tone={tone} dot={false}>
        {row.rel.text}
      </Badge>
      <div className="flex gap-2 max-md:w-full">
        <Button
          variant="outline"
          size="sm"
          iconLeft={<Icon name="beef" size={14} />}
          className="max-md:min-h-12 max-md:flex-1"
          onClick={() => onDetail(a)}
        >
          Ver animal
        </Button>
        {kind === 'overdue' && canWrite && onEdit && (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Icon name="syringe" size={14} />}
            className="max-md:min-h-12 max-md:flex-1"
            onClick={() => onEdit(row)}
          >
            Marcar como aplicada
          </Button>
        )}
      </div>
    </div>
  )
}

/** Alertas inside the same card as the other tabs: the tabs on top, the alerts below. */
function AlertasTab({
  tabs,
  ...props
}: React.ComponentProps<typeof AlertasBody> & { tabs: React.ReactNode }) {
  return (
    <ListPanel toolbar={<TabCardHeader tabs={tabs} />}>
      <div className="lg:p-4">
        <AlertasBody {...props} />
      </div>
    </ListPanel>
  )
}

function AlertasBody({
  historial,
  animals,
  onDetail,
  onNew: _onNew,
  onEdit,
  canWrite,
  syncKey: _syncKey,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  onDetail: (a: AnimalSimple) => void
  onNew?: (animalId?: string) => void
  onEdit?: (r: VacunaRecord) => void
  canWrite?: boolean
  syncKey?: number
}) {
  const overdue: AlertRow[] = []
  const upcoming: AlertRow[] = []
  historial.forEach((r) => {
    if (isNextDoseExpired(r)) {
      const rel = relDays(r.proxima) ?? { kind: 'overdue' as const, text: 'Vencida', days: -1 }
      overdue.push({ ...r, rel })
    } else if (isNextDoseDueWithin(r, 30)) {
      const rel = relDays(r.proxima) ?? {
        kind: 'future' as const,
        text: fmtDate(r.proxima),
        days: 999,
      }
      upcoming.push({ ...r, rel })
    }
  })
  overdue.sort((a, b) => a.rel.days - b.rel.days)
  upcoming.sort((a, b) => a.rel.days - b.rel.days)

  const calendario = (
    <CalendarioVacunaciones
      animals={animals}
      onAnimalDetail={onDetail}
      vaccineRecords={historial}
    />
  )

  if (overdue.length === 0 && upcoming.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <div className="rounded-xl border border-border bg-white">
          <EmptyState
            icon="circle-check"
            title="Sin alertas activas"
            description="No hay vacunas vencidas ni próximas en los próximos 30 días."
          />
        </div>
        {calendario}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {overdue.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="flex items-center gap-2 border-b border-border bg-background px-4 py-2.5 md:px-5">
            <Icon name="triangle-alert" size={15} className="text-destructive-700" />
            <h3 className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              Vacunas vencidas ({overdue.length})
            </h3>
          </div>
          {overdue.map((r) => (
            <VacunaAlertRow
              key={r._uuid}
              row={r}
              kind="overdue"
              animals={animals}
              onDetail={onDetail}
              onEdit={onEdit}
              canWrite={canWrite}
            />
          ))}
        </section>
      )}
      {upcoming.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="flex items-center gap-2 border-b border-border bg-background px-4 py-2.5 md:px-5">
            <Icon name="calendar" size={15} className="text-muted-foreground" />
            <h3 className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              Próximas vacunaciones: 30 días ({upcoming.length})
            </h3>
          </div>
          {/* Two columns on desktop, one on tablet and phone. The -1px bottom margin
              tucks the bottom border of the last row under the section border. */}
          <div className="-mb-px grid lg:grid-cols-2 lg:[&>*]:border-b lg:[&>*:nth-child(odd)]:border-r lg:[&>*]:border-muted">
            {upcoming.map((r) => (
              <VacunaAlertRow
                key={r._uuid}
                row={r}
                kind="upcoming"
                animals={animals}
                onDetail={onDetail}
                onEdit={onEdit}
                canWrite={canWrite}
              />
            ))}
          </div>
        </section>
      )}
      {calendario}
    </div>
  )
}

// ── Card header shared by the three tabs ─────────────────────────────────
/** Search on the left, the tabs centred, extras on the right: the Insumos layout. */
function TabCardHeader({
  left,
  tabs,
  right,
}: {
  left?: React.ReactNode
  tabs: React.ReactNode
  right?: React.ReactNode
}) {
  return (
    <ListPanelHeader centered>
      <div className="flex flex-wrap items-center gap-2 max-lg:order-first">{left}</div>
      <div className="lg:justify-self-center">{tabs}</div>
      <div className="flex flex-wrap items-center justify-end gap-2">{right}</div>
    </ListPanelHeader>
  )
}

// ── HistorialTab ──────────────────────────────────────────────────────────
/** Every health event. It is a history: read only; an event is corrected from its animal. */
function HistorialTab({
  historial,
  animals,
  vets,
  tabs,
  actions,
  canExportCsv,
  canExport,
  isBlocked,
  isReadOnly,
  onBlocked,
  onPastDue,
  rowLock = () => null,
  onToast,
  resetKey = 0,
  exportRequestKey = 0,
  onHasFilter,
  onExportDisabledChange,
  initialAnimal = null,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  tabs: React.ReactNode
  actions?: React.ReactNode
  canExportCsv?: boolean
  canExport?: boolean
  isBlocked?: boolean
  isReadOnly?: boolean
  /** The export guard of `useTrialGuard`, not the write one. */
  onBlocked?: () => void
  onPastDue?: () => void
  rowLock?: (r: VacunaRecord) => FacilityLock | null
  onToast?: (text: string, kind?: 'ok' | 'error') => void
  resetKey?: number
  exportRequestKey?: number
  onHasFilter?: (active: boolean) => void
  onExportDisabledChange?: (disabled: boolean) => void
  /** Opens the tab showing only this animal's events (Por animal's "Ver historial"). */
  initialAnimal?: AnimalSimple | null
}) {
  const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-')
  const [q, setQ] = useState(initialAnimal?.id ?? '')
  // An exact match on one animal, so its ID in the search box does not also match
  // longer IDs. Typing in the search drops it.
  const [animalId, setAnimalId] = useState<string | null>(initialAnimal?._uuid ?? null)
  const [eventType, setEventType] = useState<TipoEvento | 'all'>('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [exportBusy, setExportBusy] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [showExportConfirm, setShowExportConfirm] = useState(false)
  const [exportApprovalId, setExportApprovalId] = useState<string | null>(null)
  const { facilities = [], facilityId } = useActiveFacility()

  const animalMap = useMemo(() => new Map(animals.map((a) => [a._uuid, a])), [animals])
  const vetMap = useMemo(() => new Map(vets.map((v) => [v._uuid, v.nombre])), [vets])
  const facilityMap = useMemo(() => new Map(facilities.map((f) => [f.id, f.name])), [facilities])
  const tipoOf = (r: VacunaRecord) => TIPO_EVENTO_LABEL[r.tipo ?? 'vacunacion']
  const sedeOf = useCallback(
    (r: VacunaRecord) => (r.sede ? (facilityMap.get(r.sede) ?? '') : ''),
    [facilityMap],
  )
  /** What the row is about: the product, the findings or the new status. */
  const detalleOf = (r: VacunaRecord) =>
    r.tipo === 'revision'
      ? (r.hallazgos ?? '')
      : r.tipo === 'cambio_estado'
        ? (ESTADOS_SALUD.find((e) => e.value === r.estadoNuevo)?.label ?? r.estadoNuevo ?? '')
        : r.vacuna
  const withDose = (r: VacunaRecord) =>
    (r.tipo ?? 'vacunacion') in { vacunacion: 1, tratamiento: 1 }

  // Historial shows historical events that occurred in the selected facility (`r.sede`),
  // falling back to the animal's facility for legacy/offline records without `r.sede`.
  const historialInFacility = useMemo(() => {
    if (!facilityId) return historial
    return historial.filter((r) => {
      if (r.sede) return r.sede === facilityId
      const a = animalMap.get(r.animalId)
      return a?.sede === facilityId
    })
  }, [historial, facilityId, animalMap])

  const searched = useMemo(() => {
    const rows = [...historialInFacility].sort((a, b) => b.aplicada.localeCompare(a.aplicada))
    if (animalId) return rows.filter((r) => r.animalId === animalId)
    if (!q) return rows
    const t = q.toLowerCase()
    return rows.filter((r) => {
      const a = animalMap.get(r.animalId)
      return (
        r.vacuna.toLowerCase().includes(t) ||
        a?.nombre.toLowerCase().includes(t) ||
        a?.id.toLowerCase().includes(t)
      )
    })
  }, [historialInFacility, q, animalMap, animalId])

  // The supply the event discounted from Insumos and how much of its stock unit it used.
  const { insumos } = useInsumos()
  const supplyName = useMemo(() => new Map(insumos.map((i) => [i._uuid, i.nombre])), [insumos])
  const suppliedOf = (r: VacunaRecord) => {
    const id = r.dose_supply ?? r.supply_used
    if (!id) return ''
    const qty = r.dose_quantity ?? r.quantity_used
    const unit = r.dose_supply ? (r.dose_supply_unit ?? '') : ''
    return [
      supplyName.get(id) ?? 'Insumo eliminado',
      qty != null ? `${fmtQty(qty)} ${unit}`.trim() : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  const columns = useMemo(
    () =>
      orderByFieldKeys(
        [
          col<VacunaRecord>({
            key: 'animal',
            label: 'Animal (nombre e identificador)',
            filter: 'list',
            value: (r) => {
              const a = animalMap.get(r.animalId)
              return a ? `${a.nombre} ${a.id}` : ''
            },
            tabs: [
              {
                key: 'nombre',
                label: 'Nombre',
                value: (r) => animalMap.get(r.animalId)?.nombre ?? '',
              },
              { key: 'id', label: 'ID', value: (r) => animalMap.get(r.animalId)?.id ?? '' },
            ],
          }),
          col<VacunaRecord>({
            key: 'tipo',
            label: 'Tipo de evento',
            filter: 'list',
            value: tipoOf,
          }),
          col<VacunaRecord>({
            key: 'detalle',
            label: 'Vacuna o medicamento',
            filter: 'text',
            value: detalleOf,
          }),
          col<VacunaRecord>({
            key: 'aplicada',
            label: 'Fecha de aplicación',
            filter: 'date',
            value: (r) => r.aplicada,
            maxDate: localToday(),
          }),
          col<VacunaRecord>({ key: 'sede', label: 'Sede', filter: 'list', value: sedeOf }),
          col<VacunaRecord>({
            key: 'ubicacion',
            label: 'Ubicación',
            filter: 'list',
            value: (r) => r.ubicacion ?? '',
          }),
          col<VacunaRecord>({
            key: 'proxima',
            label: 'Fecha de la próxima dosis',
            filter: 'date',
            future: true,
            value: (r) => r.proxima || null,
          }),
          col<VacunaRecord>({
            key: 'dosis',
            label: 'Dosis aplicada',
            filter: 'number',
            rangeDecimals: QTY_DECIMALS,
            value: (r) => (withDose(r) ? r.dosis : null),
          }),
          col<VacunaRecord>({
            key: 'insumo',
            label: 'Insumo descontado',
            filter: 'list',
            value: suppliedOf,
          }),
          col<VacunaRecord>({
            key: 'lote',
            label: 'Lote del medicamento',
            filter: 'list',
            value: (r) => r.lote ?? '',
          }),
          col<VacunaRecord>({
            key: 'resultado',
            label: 'Resultado del tratamiento',
            filter: 'list',
            value: (r) => (withDose(r) ? (RESULT_LABEL[r.resultado] ?? r.resultado) : ''),
          }),
          col<VacunaRecord>({
            key: 'estadoProxima',
            label: 'Estado de la próxima dosis',
            filter: 'list',
            value: (r) => {
              const st = nextDoseState(r)
              return st === 'sin-fecha' ? '' : NEXT_DOSE_LABEL[st]
            },
          }),
          col<VacunaRecord>({
            key: 'veterinario',
            label: 'Veterinario',
            filter: 'list',
            value: (r) => vetMap.get(r.veterinario) ?? '',
          }),
          col<VacunaRecord>({
            key: 'horas',
            label: 'Horas de trabajo',
            filter: 'number',
            format: 'hours',
            rangeDecimals: 2,
            value: (r) => r.horas ?? null,
          }),
          col<VacunaRecord>({
            key: 'aplicadaPor',
            label: 'Aplicada por',
            filter: 'list',
            value: (r) => (r.aplicadaPor ? (vetMap.get(r.aplicadaPor) ?? '') : ''),
          }),
          col<VacunaRecord>({
            key: 'treatment_cost',
            label: 'Costo extra',
            filter: 'number',
            format: 'money',
            value: (r) => r.treatment_cost ?? null,
          }),
          col<VacunaRecord>({
            key: 'costo',
            label: 'Costo total',
            filter: 'number',
            format: 'money',
            value: (r) => r.total_cost ?? r.treatment_cost ?? null,
          }),
          notesCol<VacunaRecord>('notas', (r) => r.notas, 'Notas del evento'),
          col<VacunaRecord>({
            key: 'created_at',
            label: 'Fecha de creación',
            filter: 'date',
            value: (r) => r.createdAt ?? '',
          }),
        ],
        VAC_FIELD_ORDER,
        (c) => c.key,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [animalMap, vetMap, sedeOf, supplyName],
  )
  const typeFiltered = useMemo(
    () =>
      eventType === 'all'
        ? searched
        : searched.filter((record) => (record.tipo ?? 'vacunacion') === eventType),
    [searched, eventType],
  )
  const table = useTableControls(typeFiltered, columns)
  const filtered = table.rows
  const resetTable = table.reset
  const hasFilter = !!q || eventType !== 'all' || table.isDirty

  useEffect(() => {
    setPage(1)
  }, [q, eventType, table.filters])

  const clearAll = useCallback(() => {
    setQ('')
    setAnimalId(null)
    setEventType('all')
    resetTable()
  }, [resetTable])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  const RESULTADO_TONE: Record<string, 'success' | 'error' | 'neutral'> = {
    exitoso: 'success',
    reacción: 'error',
    pendiente: 'neutral',
  }

  const doExport = () => {
    setExportBusy(true)
    try {
      triggerDownload(
        `salud_animal_${todayInBogota()}.csv`,
        vacunasToCSV(filtered, animals, vets, facilityMap),
      )
      onToast?.(
        `${filtered.length} ${filtered.length === 1 ? 'registro exportado' : 'registros exportados'} a CSV`,
      )
      logCsvActivity('exportacion', 'salud', filtered.length)
      if (exportApprovalId) consumeExportApproval(exportApprovalId)
      setShowExportConfirm(false)
    } finally {
      setExportBusy(false)
    }
  }

  const exportCsv = useCallback(async () => {
    if (filtered.length === 0 || exportBusy) return
    if (isBlocked) {
      onBlocked?.()
      return
    }
    if (isReadOnly) {
      onPastDue?.()
      return
    }
    if (!canExport) {
      onToast?.(EXPORT_ROLE_BLOCKED_MSG, 'error')
      return
    }
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('salud')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    setExportApprovalId(id)
    setShowExportConfirm(true)
  }, [
    animals,
    canExport,
    exportBusy,
    facilityMap,
    filtered,
    isBlocked,
    isReadOnly,
    onBlocked,
    onPastDue,
    onToast,
    vets,
  ])

  const exportRequestRef = useRef(exportRequestKey)
  useEffect(() => {
    if (exportRequestKey === exportRequestRef.current) return
    exportRequestRef.current = exportRequestKey
    void exportCsv()
  }, [exportRequestKey, exportCsv])

  useEffect(() => {
    if (resetKey > 0) clearAll()
  }, [resetKey, clearAll])

  useEffect(() => {
    onHasFilter?.(hasFilter)
  }, [hasFilter, onHasFilter])

  useEffect(() => {
    onExportDisabledChange?.(!canExportCsv || filtered.length === 0 || exportBusy)
  }, [canExportCsv, filtered.length, exportBusy, onExportDisabledChange])

  const noResults = (
    <EmptyState
      icon="syringe"
      title="Sin eventos registrados"
      filtered
      action={<ClearFiltersButton size="sm" onClick={clearAll} />}
    />
  )

  return (
    <ListPanel
      actions={actions}
      toolbar={
        <TabCardHeader
          tabs={tabs}
          left={
            <SearchField
              variant="toolbar"
              placeholder="Buscar animal o vacuna…"
              value={q}
              onChange={(e) => {
                setAnimalId(null)
                setQ(e.target.value)
              }}
            />
          }
          right={
            <div className="flex items-center gap-2">
              <ChipGroup
                label="Tipo de evento"
                className="hidden lg:flex"
                all={{
                  active: eventType === 'all',
                  count: historialInFacility.length,
                  onClick: () => setEventType('all'),
                }}
              >
                {(Object.keys(TIPO_EVENTO_LABEL) as TipoEvento[]).map((type) => (
                  <Chip
                    key={type}
                    active={eventType === type}
                    count={
                      historialInFacility.filter((record) => (record.tipo ?? 'vacunacion') === type)
                        .length
                    }
                    onClick={() => setEventType(type)}
                  >
                    {TIPO_EVENTO_LABEL[type]}
                  </Chip>
                ))}
              </ChipGroup>
            </div>
          }
        />
      }
      footer={
        historialInFacility.length > 0 && (
          <Pagination
            total={filtered.length}
            pageSize={pageSize}
            page={page}
            onPage={setPage}
            onPageSize={setPageSize}
          />
        )
      }
    >
      {historialInFacility.length === 0 ? (
        <EmptyState
          icon="syringe"
          title="Sin eventos registrados"
          description="Agrega tu primer evento o impórtalos desde una plantilla."
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground shrink-0 lg:px-4 lg:pt-3">
            {filtered.length !== historialInFacility.length
              ? `${filtered.length} de ${historialInFacility.length} registros`
              : `${historialInFacility.length} ${historialInFacility.length === 1 ? 'registro' : 'registros'} en total`}
          </p>

          {/* Mobile cards */}
          {filtered.length > 0 && (
            <div className="lg:hidden space-y-3">
              {paginated.map((r) => {
                const a = animalMap.get(r.animalId)
                const proxRel = r.proximaAplicada ? null : relDays(r.proxima)
                const sede = sedeOf(r)
                return (
                  <div
                    key={r._uuid}
                    {...lockedRowProps(rowLock(r))}
                    className={cn(
                      'bg-white border border-border rounded-xl p-4 space-y-2',
                      rowLock(r) && LOCKED_ROW_CLASS,
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                          {tipoOf(r)}
                        </p>
                        <p className="font-semibold text-foreground text-sm inline-flex items-center gap-0 break-words">
                          {detalleOf(r) || '-'}
                          <DirtyIndicator isDirty={r._dirty} />
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {a?.nombre ?? '-'} · <span className="font-mono">{a?.id ?? '-'}</span>
                        </p>
                      </div>
                      {withDose(r) && (
                        <div className="flex flex-col items-end gap-1">
                          <Badge tone={RESULTADO_TONE[r.resultado] ?? 'neutral'}>
                            Dosis: {RESULT_LABEL[r.resultado] ?? r.resultado}
                          </Badge>
                          <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                            Próxima: <NextDoseBadge r={r} />
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="text-xs space-y-1 pt-2 border-t border-border">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Fecha</span>
                        <span>{fmtDateTime(r.aplicada)}</span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Sede y ubicación</span>
                        <span className="text-right">
                          {[sede, r.ubicacion].filter(Boolean).join(' · ') || '-'}
                        </span>
                      </div>
                      {withDose(r) && (
                        <>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Próxima dosis</span>
                            <span
                              className={cn(
                                proxRel?.kind === 'overdue' && 'text-destructive-700 font-semibold',
                                (proxRel?.kind === 'today' || proxRel?.kind === 'tomorrow') &&
                                  'text-warning-700 font-semibold',
                              )}
                            >
                              {fmtDate(r.proxima)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Dosis</span>
                            <span>
                              {fmtQty(r.dosis)} {r.unidad}
                            </span>
                          </div>
                        </>
                      )}
                      {(r.total_cost ?? r.treatment_cost) != null && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Costo total</span>
                          <span>{fmtCOP(r.total_cost ?? r.treatment_cost)}</span>
                        </div>
                      )}
                      {vetMap.get(r.veterinario) && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Veterinario</span>
                          <span>{vetMap.get(r.veterinario)}</span>
                        </div>
                      )}
                      {r.notas && (
                        <div className="flex justify-between gap-3">
                          <span className="text-muted-foreground">Notas</span>
                          <span className="text-right break-words">{r.notas}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Desktop table */}
          <DataTable
            className="hidden lg:block"
            isEmpty={filtered.length === 0}
            emptyState={noResults}
          >
            <DataHead>
              <ColumnHeads columns={columns} controls={table} />
            </DataHead>
            <tbody>
              {paginated.map((r) => {
                const a = animalMap.get(r.animalId)
                const proxRel = r.proximaAplicada ? null : relDays(r.proxima)
                const dose = withDose(r)
                return (
                  <DataRow key={r._uuid} lock={rowLock(r)}>
                    <NameCell
                      icon={a ? <AnimalTypeIcon tipo={a.especie} /> : undefined}
                      name={a?.nombre ?? '-'}
                      code={a?.id ?? '-'}
                    />
                    <td className={cn(TD, 'whitespace-nowrap')}>
                      <Badge tone={TIPO_EVENTO_TONE[r.tipo ?? 'vacunacion']}>{tipoOf(r)}</Badge>
                    </td>
                    <td className={cn(TD, 'font-medium max-w-[260px]')}>
                      <span className="inline-flex items-center gap-0 break-words">
                        {detalleOf(r) || '-'}
                        <DirtyIndicator isDirty={r._dirty} />
                      </span>
                    </td>
                    <DateCell value={fmtDateTime(r.aplicada)} />
                    <td className={cn(TD, 'whitespace-nowrap')}>{sedeOf(r) || '-'}</td>
                    <td className={cn(TD, 'whitespace-nowrap')}>{r.ubicacion || '-'}</td>
                    <DateCell
                      value={
                        <>
                          {fmtDate(r.proxima)}
                          {r.proxima && r.proximaHora ? ` ${r.proximaHora}` : ''}
                        </>
                      }
                      subtext={proxRel?.text}
                    />
                    <QtyCell
                      value={dose ? fmtQty(r.dosis) : '-'}
                      unit={dose ? r.unidad : undefined}
                    />
                    <td className={TD}>{suppliedOf(r) || '-'}</td>
                    <td className={cn(TD, 'font-mono text-xs text-muted-foreground')}>
                      {r.lote || '-'}
                    </td>
                    <td className={TD}>
                      {dose ? (RESULT_LABEL[r.resultado] ?? r.resultado) : '-'}
                    </td>
                    <td className={TD}>{dose ? NEXT_DOSE_LABEL[nextDoseState(r)] : '-'}</td>
                    <td className={cn(TD, 'whitespace-nowrap')}>
                      {vetMap.get(r.veterinario) ?? '-'}
                    </td>
                    <QtyCell value={r.horas == null ? '-' : r.horas} />
                    <td className={cn(TD, 'whitespace-nowrap')}>
                      {(r.aplicadaPor && vetMap.get(r.aplicadaPor)) || '-'}
                    </td>
                    <MoneyCell value={fmtCOP(r.treatment_cost)} tone="expense" />
                    <MoneyCell value={fmtCOP(r.total_cost ?? r.treatment_cost)} tone="expense" />
                    <CreatedAtCell value={r.createdAt} />
                    <NoteCell note={r.notas || null} maxWidthClass="max-w-[240px]" />
                  </DataRow>
                )
              })}
            </tbody>
          </DataTable>
        </>
      )}

      {showExportReq && (
        <ExportRequestModal
          module="salud"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}
      {showExportConfirm && (
        <ExportConfirmModal
          module="salud"
          rowCount={filtered.length}
          busy={exportBusy}
          onClose={() => setShowExportConfirm(false)}
          onConfirm={doExport}
        />
      )}
    </ListPanel>
  )
}

// ── PorAnimalTab ──────────────────────────────────────────────────────────
function AnimalStateBadge({ estado }: { estado: string }) {
  const tones: Record<string, 'success' | 'error' | 'warning' | 'info' | 'neutral'> = {
    Saludable: 'success',
    Enfermo: 'error',
    'En cuarentena': 'warning',
    'En tratamiento': 'info',
    'Vacunación pendiente': 'neutral',
    'Recién nacido': 'info',
  }
  return <Badge tone={tones[estado] ?? 'neutral'}>{estado}</Badge>
}

function PorAnimalTab({
  historial,
  animals,
  vets,
  animalesLoading,
  onNew,
  canWrite,
  onDetail,
  onHistory,
  tabs,
  actions,
  resetKey = 0,
  onHasFilter,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  animalesLoading?: boolean
  onNew: (animalId?: string) => void
  canWrite?: boolean
  onDetail: (a: AnimalSimple) => void
  /** Opens Historial filtered to this animal, where each event is edited or deleted. */
  onHistory: (a: AnimalSimple) => void
  tabs: React.ReactNode
  actions?: React.ReactNode
  /** Bumped by the page header's Limpiar filtros: clears this tab's search and filters. */
  resetKey?: number
  onHasFilter?: (active: boolean) => void
}) {
  const [q, setQ] = useState('')
  const [healthFilter, setHealthFilter] = useState<'all' | 'expired' | 'due' | 'current'>('all')

  const base = useMemo(() => animals.filter((a) => a.estado !== 'Fallecido'), [animals])
  const vetMap = useMemo(() => new Map(vets.map((v) => [v._uuid, v.nombre])), [vets])
  const summaries = useMemo(
    () =>
      new Map(
        base.map((a) => [
          a._uuid,
          buildAnimalSummary(a, historial, undefined, (id) => vetMap.get(id) ?? ''),
        ]),
      ),
    [base, historial, vetMap],
  )
  const columns = useMemo(() => {
    const sum = (a: AnimalSimple) => summaries.get(a._uuid)!
    return [
      col<AnimalSimple>({
        key: 'nombre',
        label: 'Animal (nombre e identificador)',
        filter: 'list',
        value: (a) => a.nombre,
        tabs: [
          { key: 'nombre', label: 'Nombre', value: (a) => a.nombre },
          { key: 'id', label: 'ID', value: (a) => a.id },
        ],
      }),
      col<AnimalSimple>({
        key: 'estado',
        label: 'Estado de salud',
        filter: 'list',
        value: (a) => a.estado,
      }),
      col<AnimalSimple>({
        key: 'especie',
        label: 'Tipo de animal',
        filter: 'list',
        value: (a) => a.especie,
      }),
      col<AnimalSimple>({ key: 'raza', label: 'Raza', filter: 'list', value: (a) => a.raza ?? '' }),
      col<AnimalSimple>({
        key: 'aplicadas',
        label: 'Vacunas aplicadas',
        filter: 'number',
        value: (a) => sum(a).aplicadas,
      }),
      col<AnimalSimple>({
        key: 'vencidas',
        label: 'Vacunas vencidas',
        filter: 'number',
        value: (a) => sum(a).vencidas,
      }),
      col<AnimalSimple>({
        key: 'proximaVacuna',
        label: 'Próxima vacuna',
        filter: 'list',
        value: (a) => sum(a).proximaVacuna ?? '',
      }),
      col<AnimalSimple>({
        key: 'proxima',
        label: 'Fecha de la próxima dosis',
        filter: 'date',
        sortFirst: 'asc',
        future: true,
        value: (a) => sum(a).proxima ?? '',
      }),
      col<AnimalSimple>({
        key: 'responsable',
        label: 'Responsable',
        filter: 'list',
        value: (a) => sum(a).responsable,
      }),
      notesCol<AnimalSimple>('notas', (a) => sum(a).notas, 'Notas del animal'),
      plainCol<AnimalSimple>('acciones', 'Acciones', 'right'),
    ]
  }, [summaries])

  const searched = useMemo(() => searchRows(base, q, (a) => [a.nombre, a.id, a.especie]), [base, q])
  const healthFiltered = useMemo(
    () =>
      searched.filter((animal) => {
        const summary = summaries.get(animal._uuid)!
        if (healthFilter === 'expired') return summary.hasExpired
        if (healthFilter === 'due') return !summary.hasExpired && summary.hasDueSoon
        if (healthFilter === 'current') return !summary.hasExpired && !summary.hasDueSoon
        return true
      }),
    [searched, summaries, healthFilter],
  )
  const table = useTableControls(healthFiltered, columns, {}, { key: 'nombre', dir: 'asc' })
  const pager = usePagination(table.rows, [q, healthFilter, table.filters])
  const hasFilter = !!q || healthFilter !== 'all' || table.isDirty
  const resetTable = table.reset

  const clearFilters = useCallback(() => {
    setQ('')
    setHealthFilter('all')
    resetTable()
  }, [resetTable])

  const animalsEmpty = (
    <EmptyState
      icon="rabbit"
      title="Sin animales registrados"
      description={
        hasFilter ? undefined : 'Registra animales en el módulo Animales para llevar su salud.'
      }
      filtered={hasFilter}
      action={hasFilter && <ClearFiltersButton size="sm" onClick={clearFilters} />}
    />
  )

  useEffect(() => {
    if (resetKey > 0) clearFilters()
  }, [resetKey, clearFilters])

  useEffect(() => {
    onHasFilter?.(hasFilter)
  }, [hasFilter, onHasFilter])

  return (
    <ListPanel
      actions={actions}
      toolbar={
        <TabCardHeader
          tabs={tabs}
          left={
            <SearchField
              variant="toolbar"
              placeholder="Buscar nombre, código o especie…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          }
          right={
            <ChipGroup
              label="Estado de la próxima dosis"
              className="hidden lg:flex"
              all={{
                active: healthFilter === 'all',
                count: base.length,
                onClick: () => setHealthFilter('all'),
              }}
            >
              <Chip
                active={healthFilter === 'expired'}
                count={[...summaries.values()].filter((summary) => summary.hasExpired).length}
                onClick={() => setHealthFilter('expired')}
              >
                Con dosis vencida
              </Chip>
              <Chip
                active={healthFilter === 'due'}
                count={
                  [...summaries.values()].filter(
                    (summary) => !summary.hasExpired && summary.hasDueSoon,
                  ).length
                }
                onClick={() => setHealthFilter('due')}
              >
                Próxima dosis en 30 días
              </Chip>
              <Chip
                active={healthFilter === 'current'}
                count={
                  [...summaries.values()].filter(
                    (summary) => !summary.hasExpired && !summary.hasDueSoon,
                  ).length
                }
                onClick={() => setHealthFilter('current')}
              >
                Al día
              </Chip>
            </ChipGroup>
          }
        />
      }
      footer={table.rows.length > 0 && <Pagination {...pager.props} />}
    >
      {/* Mobile cards */}
      {!(animalesLoading && animals.length === 0) && table.rows.length > 0 && (
        <div className="lg:hidden space-y-3">
          {pager.rows.map((a) => {
            const s = summaries.get(a._uuid)!
            return (
              <div key={a._uuid} className="bg-white border border-border rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => onDetail(a)}
                      className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                    >
                      {a.nombre}
                    </button>
                    <p className="text-xs text-muted-foreground font-mono">
                      {a.id} · {a.especie}
                    </p>
                  </div>
                  <AnimalStateBadge estado={a.estado} />
                </div>
                <div className="text-xs space-y-1 pt-2 border-t border-border">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Vacunas aplicadas</span>
                    <span className="font-semibold">{s.aplicadas}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Vacunas vencidas</span>
                    <span className="font-semibold">{s.vencidas}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Próxima vacuna</span>
                    <span>{s.proximaVacuna || '-'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Próxima</span>
                    <span className="text-right">{fmtDate(s.proxima ?? '')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Responsable</span>
                    <span>{s.responsable || '-'}</span>
                  </div>
                </div>
                <div className="flex gap-2 pt-2 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    iconLeft={<Icon name="history" size={14} />}
                    className="flex-1 max-md:min-h-12"
                    onClick={() => onHistory(a)}
                  >
                    Ver historial
                  </Button>
                  {canWrite && (
                    <Button
                      variant="outline"
                      size="sm"
                      iconLeft={<Icon name="syringe" size={14} />}
                      className="flex-1 max-md:min-h-12"
                      onClick={() => onNew(a._uuid)}
                    >
                      Agregar vacuna
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Desktop table */}
      <DataTable
        className="hidden lg:block"
        loading={animalesLoading && animals.length === 0}
        loadingState={
          <ListSkeleton rows={6} label="Cargando animales…" className="lg:px-4 lg:py-3" />
        }
        isEmpty={table.rows.length === 0}
        emptyState={animalsEmpty}
      >
        <DataHead>
          <ColumnHeads columns={columns} controls={table} />
        </DataHead>
        <tbody>
          {pager.rows.map((a) => {
            const s = summaries.get(a._uuid)!
            return (
              <DataRow key={a._uuid}>
                <NameCell
                  icon={<AnimalTypeIcon tipo={a.especie} />}
                  name={a.nombre}
                  code={a.id}
                  onOpen={() => onDetail(a)}
                />
                <td className={TD}>
                  <AnimalStateBadge estado={a.estado} />
                </td>
                <td className={TD}>{a.especie || '-'}</td>
                <td className={TD}>{a.raza || '-'}</td>
                <QtyCell value={s.aplicadas} />
                <QtyCell value={s.vencidas} />
                <td className={TD}>{s.proximaVacuna || '-'}</td>
                <DateCell value={fmtDate(s.proxima ?? '')} />
                <td className={TD}>{s.responsable || '-'}</td>
                <NoteCell note={s.notas || null} maxWidthClass="max-w-[240px]" />
                <ActionsCell>
                  <RowActions
                    extra={[
                      {
                        key: 'history',
                        icon: 'history',
                        label: `Ver historial de ${a.nombre}`,
                        title: 'Ver historial',
                        onClick: () => onHistory(a),
                      },
                      ...(canWrite
                        ? [
                            {
                              key: 'vaccinate',
                              icon: 'syringe' as const,
                              label: 'Agregar vacuna',
                              title: 'Agregar vacuna',
                              onClick: () => onNew(a._uuid),
                            },
                          ]
                        : []),
                    ]}
                  />
                </ActionsCell>
              </DataRow>
            )
          })}
        </tbody>
      </DataTable>
    </ListPanel>
  )
}

// ── VacunaForm ────────────────────────────────────────────────────────────
const ESTADOS_SALUD: { value: string; label: string }[] = [
  { value: 'sano', label: 'Saludable' },
  { value: 'enfermo', label: 'Enfermo' },
  { value: 'en_tratamiento', label: 'En tratamiento' },
  { value: 'cuarentena', label: 'Cuarentena' },
]

/**
 * Where the animal was on the event's date. Online it asks the backend's
 * location history (`/animals/{id}/location-at/`); offline, or before it
 * answers, it shows the animal's current place and flags it as approximate. An
 * edit that keeps its animal and date shows what the record stored.
 */
function useEventPlace(
  animalId: string,
  day: string,
  animals: AnimalSimple[],
  isOnline: boolean,
  initial?: VacunaRecord,
): { sede: string | null; ubicacion: string; approx: boolean } {
  const animal = animals.find((a) => a._uuid === animalId)
  const unchanged =
    !!initial && initial.animalId === animalId && initial.aplicada.slice(0, 10) === day
  const [fetched, setFetched] = useState<{
    key: string
    sede: string | null
    ubicacion: string
  } | null>(null)
  const key = `${animalId}|${day}`
  useEffect(() => {
    if (unchanged || !animalId || !day || !isOnline) return
    let alive = true
    fetchWithAuth(`/api/v1/animals/${animalId}/location-at/?date=${day}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { facility?: string | null; location?: string } | null) => {
        if (alive && b) setFetched({ key, sede: b.facility ?? null, ubicacion: b.location ?? '' })
      })
      .catch(() => {
        /* offline fallback below */
      })
    return () => {
      alive = false
    }
  }, [animalId, day, isOnline, key, unchanged])
  if (unchanged)
    return { sede: initial.sede ?? null, ubicacion: initial.ubicacion ?? '', approx: false }
  if (fetched?.key === key)
    return { sede: fetched.sede, ubicacion: fetched.ubicacion, approx: false }
  return { sede: animal?.sede ?? null, ubicacion: animal?.ubicacion ?? '', approx: !isOnline }
}

type VacunaDraft = {
  _uuid: string
  id: string
  tipo: TipoEvento
  aplicadaPor: string
  lote: string
  hallazgos: string
  estadoNuevo: string
  /** Medication supply of a treatment; a vaccination uses the Vacuna supply named like it. */
  medSupply: string
  animalId: string
  vacuna: string
  aplicada: string
  aplicadaHora: string
  dosis: string
  unidad: string
  veterinario: string
  horas: string
  proxima: string
  proximaAplicada: boolean
  resultado: Resultado
  treatment_cost: string
  supply_used: string
  quantity_used: string
  proximaHora: string
  notas: string
}

function VacunaForm({
  initial,
  defaultAnimalId,
  fromDose,
  records,
  animals,
  vets,
  team,
  onCancel,
  onSave,
  isAdmin,
  currentUserId,
  insumos,
}: {
  initial?: VacunaRecord
  defaultAnimalId?: string
  /** The record whose pending next dose this new event applies: its animal,
   * type and product come filled and locked. */
  fromDose?: VacunaRecord
  records: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  /** The whole team, for "Aplicada por"; the vets when it did not load. */
  team: Usuario[]
  onCancel: () => void
  onSave: (r: VacunaRecord) => void
  isAdmin: boolean
  currentUserId: string
  insumos: Insumo[]
}) {
  const [d, setD] = useState<VacunaDraft>(() =>
    initial
      ? {
          ...initial,
          aplicada: initial.aplicada.includes('T')
            ? initial.aplicada.slice(0, 10)
            : initial.aplicada,
          aplicadaHora: initial.aplicada.includes('T') ? initial.aplicada.slice(11, 16) : '',
          dosis: String(initial.dosis),
          treatment_cost: String(initial.treatment_cost ?? ''),
          supply_used: initial.supply_used ?? '',
          quantity_used: String(initial.quantity_used ?? ''),
          proximaHora: initial.proximaHora ?? '',
          notas: initial.notas ?? '',
          tipo: initial.tipo ?? 'vacunacion',
          aplicadaPor: initial.aplicadaPor ?? '',
          lote: initial.lote ?? '',
          hallazgos: initial.hallazgos ?? '',
          estadoNuevo: initial.estadoNuevo ?? '',
          medSupply: initial.dose_supply ?? '',
          horas: initial.horas != null ? String(initial.horas) : '',
        }
      : {
          _uuid: '',
          id: nextId(records),
          tipo: fromDose?.tipo ?? 'vacunacion',
          aplicadaPor: '',
          lote: '',
          hallazgos: '',
          estadoNuevo: '',
          medSupply: fromDose?.dose_supply ?? '',
          animalId: fromDose?.animalId ?? defaultAnimalId ?? animals[0]?._uuid ?? '',
          // The vaccine always comes from Insumos (category Vacuna, with stock).
          vacuna:
            fromDose?.vacuna ??
            [...insumos]
              .filter((i) => i.categoria === 'Vacuna' && i.cantidad > 0)
              .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))[0]?.nombre ??
            '',
          aplicada: localToday(),
          aplicadaHora: new Date().toTimeString().slice(0, 5),
          dosis: fromDose ? String(fromDose.dosis) : '5',
          unidad: fromDose?.unidad ?? 'ml',
          veterinario: isAdmin ? '' : currentUserId,
          horas: '',
          proxima: '',
          proximaAplicada: false,
          resultado: 'exitoso',
          treatment_cost: '',
          supply_used: '',
          quantity_used: '',
          proximaHora: '',
          notas: '',
        },
  )
  const initialRef = useRef(d)
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)
  const { facilities = [] } = useActiveFacility()
  const isOnline = useOnlineStatus()
  const place = useEventPlace(d.animalId, d.aplicada, animals, isOnline, initial)
  const sedeName = place.sede
    ? (facilities.find((f) => f.id === place.sede)?.name ?? 'Sede')
    : 'Sin sede'

  const set = (k: keyof VacunaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))

  const isVac = d.tipo === 'vacunacion'
  const isTrat = d.tipo === 'tratamiento'
  const withProduct = isVac || isTrat
  const selectedAnimalFacility =
    place.sede || animals.find((a) => a._uuid === d.animalId)?.sede || null
  const scopedInsumos = selectedAnimalFacility
    ? insumos.filter((i) => !i.facility || i.facility === selectedAnimalFacility)
    : insumos
  const vacunaInsumos = scopedInsumos.filter((i) => i.categoria === 'Vacuna' && i.cantidad > 0)
  const medInsumos = scopedInsumos.filter((i) => i.categoria === 'Medicamento')
  const matchedVacInsumo = vacunaInsumos.find((i) => i.nombre === d.vacuna) ?? null
  // The product supply the dose comes out of: the Vacuna named like the vaccine,
  // or the medication picked for a treatment.
  const productSupply = isVac
    ? matchedVacInsumo
    : isTrat
      ? (medInsumos.find((i) => i._uuid === d.medSupply) ?? null)
      : null
  // A new vaccination needs a vaccine registered in Insumos; an edit keeps the name it had.
  const vaccineFromInsumos = !isVac || !!initial || matchedVacInsumo !== null
  // The dose takes up to 3 decimals (0,125 ml).
  const doseNum = quantityFromClean(d.dosis)
  // What saving discounts, in the stock's unit (read-only, never typed): the
  // backend applies the same conversion. Fixed once registered.
  const discount =
    !initial && productSupply && doseNum !== null && doseNum > 0
      ? doseStockDiscount(
          { dose_supply: productSupply._uuid, dosis: doseNum, unidad: d.unidad },
          insumos,
        )
      : null
  const unconvertible = discount !== null && discount.cantidad === null
  const stockExceeded =
    discount !== null &&
    discount.cantidad !== null &&
    productSupply !== null &&
    discount.cantidad > productSupply.cantidad

  const typeValid =
    (withProduct && d.vacuna.trim() && doseNum !== null && doseNum > 0) ||
    (d.tipo === 'revision' && d.hallazgos.trim()) ||
    (d.tipo === 'cambio_estado' && d.estadoNuevo)

  // An animal that left the herd (sold, dead or given de baja) can still get an event
  // dated up to the day it left, never after. An edit keeps an older date it already had.
  const exitDay = animals.find((a) => a._uuid === d.animalId)?.salida?.slice(0, 10) || null
  const maxDay = exitDay && exitDay < localToday() ? exitDay : localToday()
  const afterExit =
    !!exitDay &&
    !!d.aplicada &&
    d.aplicada > exitDay &&
    (!initial || d.aplicada !== initialRef.current.aplicada)

  const valid =
    d.animalId &&
    typeValid &&
    d.aplicada &&
    // The event already happened: a future date is never valid.
    d.aplicada <= localToday() &&
    !afterExit &&
    !unconvertible &&
    // The treatment cost is required on create (0 is valid); an old record without
    // it stays editable.
    !isMissing(d.treatment_cost, initialRef.current.treatment_cost, !!initial) &&
    d.veterinario &&
    d.horas.trim() !== '' &&
    !Number.isNaN(Number(d.horas.replace(',', '.'))) &&
    Number(d.horas.replace(',', '.')) >= 0 &&
    Number(d.horas.replace(',', '.')) <= 999.99 &&
    vaccineFromInsumos &&
    !stockExceeded &&
    // The supply and its quantity are only set when registering: an edit does
    // not send them (see toBackendUpdate), so it must not demand them either.
    (!!initial || ((!d.supply_used || !!d.quantity_used) && (!d.quantity_used || !!d.supply_used)))

  const fldCls = cn(
    'w-full h-10 max-md:h-12 px-3 border border-border rounded-lg text-md text-foreground bg-white',
    'transition-[border-color,box-shadow] duration-[120ms]',
    'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
  )
  const lblCls = 'text-xs font-semibold text-muted-foreground'
  const row = (lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <label className={lblCls}>
        {lbl}
        {required ? (
          <span className="text-destructive ml-0.5">*</span>
        ) : (
          <span className="ml-1 font-normal text-muted-foreground">(opcional)</span>
        )}
      </label>
      {children}
    </div>
  )
  return (
    <>
      <div className="flex items-start justify-between gap-3 px-4 pt-5 pb-3 md:px-6 shrink-0">
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary">
            <Icon name="syringe" size={20} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-lg font-bold text-foreground tracking-tight">
              {initial
                ? `Editar ${TIPO_EVENTO_LABEL[d.tipo].toLowerCase()}`
                : fromDose
                  ? 'Aplicar próxima dosis'
                  : 'Nuevo evento de salud'}
            </h2>
            {defaultAnimalId ? (
              (() => {
                const a = animals.find((x) => x._uuid === d.animalId)
                if (!a) return null
                return (
                  <p className="text-sm text-muted-foreground truncate">
                    {a.nombre} · <span className="font-mono">{a.id}</span>
                    {a.especie && <> · {a.especie}</>}
                    {a.raza && <> · {a.raza}</>}
                  </p>
                )
              })()
            ) : (
              <p className="text-sm text-muted-foreground">
                {initial
                  ? 'Actualiza los detalles del registro.'
                  : 'Registra una vacunación, un tratamiento, una revisión o un cambio de estado.'}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="px-4 py-3 md:px-6 overflow-y-auto flex-1">
        {(() => {
          const sort = (arr: { label: string; value: string; sub?: string }[]) =>
            [...arr].sort((a, b) => a.label.localeCompare(b.label, 'es'))
          // The vaccine or medication is the event's product (its own field); the
          // extra supply is anything else the event used.
          const supplyInsumos = scopedInsumos.filter(
            (i) => i.categoria !== 'Medicamento' && i.categoria !== 'Vacuna',
          )
          // An edited record, or the dose it applies, keeps its product even if
          // Insumos no longer has it.
          const keptProduct = (initial ?? fromDose)?.vacuna
          const vacunaOptions = sort([
            ...vacunaInsumos.map((i) => ({
              value: i.nombre,
              label: i.nombre,
              sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
            })),
            ...(keptProduct && !vacunaInsumos.some((i) => i.nombre === keptProduct)
              ? [{ value: keptProduct, label: keptProduct }]
              : []),
          ])
          const medOptions = sort([
            ...medInsumos.map((i) => ({
              value: i._uuid,
              label: i.nombre,
              sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
            })),
            ...(keptProduct && !medInsumos.some((i) => i._uuid === d.medSupply)
              ? [{ value: d.medSupply || keptProduct, label: keptProduct }]
              : []),
          ])
          const lockedTip = 'Viene de la dosis pendiente: no se cambia.'

          const fAnimal = !defaultAnimalId
            ? row(
                'Animal',
                <CustomSelect
                  value={d.animalId}
                  onChange={(v) => set('animalId', v)}
                  placeholder="Seleccionar animal"
                  searchable
                  options={sort(
                    animals.map((a) => ({
                      value: a._uuid,
                      label: a.nombre,
                      sub: a.id,
                    })),
                  )}
                />,
                true,
              )
            : null

          const fVet = row(
            'Veterinario',
            isAdmin ? (
              <CustomSelect
                value={d.veterinario}
                onChange={(v) => set('veterinario', v)}
                placeholder="Seleccionar"
                searchable
                options={sort(vets.map((v) => ({ value: v._uuid, label: v.nombre })))}
              />
            ) : (
              <input
                className={cn(
                  fldCls,
                  'bg-muted text-muted-foreground cursor-not-allowed opacity-60',
                )}
                type="text"
                value={vets.find((v) => v._uuid === d.veterinario)?.nombre || ''}
                disabled
                readOnly
              />
            ),
            true,
          )

          const fVacuna = row(
            'Vacuna',
            <div className="flex flex-col gap-1">
              <CustomSelect
                value={d.vacuna}
                onChange={(v) => set('vacuna', v)}
                placeholder={vacunaOptions.length ? 'Seleccionar vacuna' : 'Sin vacunas en Insumos'}
                searchable
                disabled={vacunaOptions.length === 0 || !!fromDose}
                disabledTip={fromDose ? lockedTip : undefined}
                options={vacunaOptions}
              />
              {!initial && vacunaInsumos.length === 0 && (
                <p className="text-xs font-medium text-destructive-700">
                  Primero registra la vacuna en Insumos (categoría Vacuna, con stock).
                </p>
              )}
              {matchedVacInsumo && !initial && (
                <p className="text-xs text-muted-foreground">
                  Stock disponible: {fmtQty(matchedVacInsumo.cantidad)} {matchedVacInsumo.unidad}
                </p>
              )}
            </div>,
            true,
          )

          const fTipo = row(
            'Tipo de evento',
            <CustomSelect
              value={d.tipo}
              onChange={(v) => setD((p) => ({ ...p, tipo: v as TipoEvento }))}
              disabled={!!initial || !!fromDose}
              disabledTip={fromDose ? lockedTip : undefined}
              options={(Object.keys(TIPO_EVENTO_LABEL) as TipoEvento[]).map((t) => ({
                value: t,
                label: TIPO_EVENTO_LABEL[t],
              }))}
            />,
            true,
          )

          // Filled from the animal's location history on the event's date; the
          // backend stores them, so a later move does not rewrite them.
          const fLugar = (
            <div className="flex flex-col gap-1.5 md:col-span-2">
              <span className={lblCls}>Sede y ubicación ese día</span>
              <div
                className={cn(fldCls, 'flex items-center bg-muted text-muted-foreground')}
                data-testid="event-place"
              >
                {d.animalId ? `${sedeName} · ${place.ubicacion || 'Sin ubicación'}` : '-'}
              </div>
              {place.approx && (
                <span className="text-xs text-muted-foreground">
                  Sin conexión se muestra la ubicación actual del animal; al sincronizar se guarda
                  la de la fecha del evento.
                </span>
              )}
            </div>
          )

          // The medication comes from Insumos (category Medicamento), like the
          // vaccine: its name is the event's product and its stock gives the dose.
          const fMedicamento = row(
            'Medicamento',
            <div className="flex flex-col gap-1">
              <CustomSelect
                value={d.medSupply || (initial || fromDose ? d.vacuna : '')}
                onChange={(v) => {
                  const sup = medInsumos.find((i) => i._uuid === v)
                  if (sup) setD((p) => ({ ...p, medSupply: sup._uuid, vacuna: sup.nombre }))
                }}
                placeholder={
                  medOptions.length ? 'Seleccionar medicamento' : 'Sin medicamentos en Insumos'
                }
                searchable
                disabled={medOptions.length === 0 || !!fromDose || !!initial}
                disabledTip={fromDose ? lockedTip : undefined}
                options={medOptions}
              />
              {!initial && medInsumos.length === 0 && (
                <p className="text-xs font-medium text-destructive-700">
                  Primero registra el medicamento en Insumos (categoría Medicamento).
                </p>
              )}
            </div>,
            true,
          )

          // Read-only: what the dose takes from the product's stock, converted
          // to the stock's unit. Never typed; fixed once registered.
          const discountText = initial
            ? initial.dose_quantity != null
              ? `${fmtQty(initial.dose_quantity)} ${initial.dose_supply_unit ?? ''}`.trim()
              : '-'
            : discount === null
              ? productSupply
                ? '-'
                : 'Sin insumo que descontar'
              : discount.cantidad === null
                ? '-'
                : `${fmtQty(discount.cantidad)} ${discount.unidad} de ${discount.nombre}`
          const fDescuento = (
            <div className="flex flex-col gap-1.5">
              <span className={lblCls}>
                {initial ? 'Cantidad descontada' : 'Cantidad a descontar'}
              </span>
              <div
                className={cn(
                  fldCls,
                  'flex items-center bg-muted text-muted-foreground',
                  (unconvertible || stockExceeded) && 'border-destructive-500',
                )}
                data-testid="dose-discount"
              >
                {discountText}
              </div>
              {unconvertible && productSupply && (
                <span className="text-xs font-medium text-destructive-700">
                  {productSupply.nombre} está en {productSupply.unidad}. Registra en Insumos cuántos{' '}
                  {d.unidad} trae cada {productSupply.unidad}.
                </span>
              )}
              {stockExceeded && productSupply && (
                <span className="text-xs font-medium text-destructive-700">
                  Supera el stock disponible ({fmtQty(productSupply.cantidad)}{' '}
                  {productSupply.unidad}).
                </span>
              )}
            </div>
          )

          const fAplicadaPor = row(
            'Aplicada por',
            <CustomSelect
              value={d.aplicadaPor}
              onChange={(v) => set('aplicadaPor', v)}
              placeholder="Sin indicar"
              searchable
              options={[
                { value: '', label: 'Sin indicar' },
                ...sort(
                  (team.length ? team : vets).map((v) => ({ value: v._uuid, label: v.nombre })),
                ),
              ]}
            />,
          )

          const fLote = row(
            'Lote de la vacuna',
            <input
              className={fldCls}
              type="text"
              maxLength={100}
              placeholder="Ej. L-2025-03"
              value={d.lote}
              onChange={(e) => set('lote', e.target.value)}
            />,
          )

          const fHallazgos = row(
            'Hallazgos',
            <textarea
              className={cn(
                'w-full min-h-10 rounded-lg border border-border bg-white px-3 py-2.5 text-md text-foreground',
                'placeholder:text-placeholder field-sizing-content resize-none',
                'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring',
              )}
              rows={2}
              maxLength={2000}
              placeholder="Ej. Cojera leve en la pata trasera"
              value={d.hallazgos}
              onChange={(e) => set('hallazgos', e.target.value)}
            />,
            true,
          )

          const currentEstado = animals.find((a) => a._uuid === d.animalId)?.estado ?? ''
          const fEstado = row(
            'Estado nuevo',
            <>
              <CustomSelect
                value={d.estadoNuevo}
                onChange={(v) => set('estadoNuevo', v)}
                placeholder="Seleccionar estado"
                disabled={!!initial}
                options={ESTADOS_SALUD.filter((e) => e.label !== currentEstado).map((e) => ({
                  value: e.value,
                  label: e.label,
                }))}
              />
              {currentEstado && (
                <span className="text-xs text-muted-foreground">
                  {initial?.estadoAnterior
                    ? `Antes: ${ESTADOS_SALUD.find((e) => e.value === initial.estadoAnterior)?.label ?? initial.estadoAnterior}`
                    : `Estado actual: ${currentEstado}`}
                </span>
              )}
            </>,
            true,
          )

          const fDosis = row(
            'Dosis',
            <div className="flex gap-2">
              <NumberInput
                bare
                className={cn(
                  fldCls,
                  stockExceeded &&
                    'border-destructive-500 focus:border-destructive-500 focus:ring-destructive-200',
                )}
                decimals={QTY_DECIMALS}
                value={d.dosis}
                onValueChange={(nv) => set('dosis', nv)}
                style={{ flex: 1 }}
              />
              <div className="w-24 shrink-0">
                <CustomSelect
                  value={d.unidad}
                  onChange={(v) => set('unidad', v)}
                  options={UNIDADES.map((u) => ({ value: u, label: u }))}
                />
              </div>
            </div>,
            true,
          )

          const fFecha = row(
            'Fecha y hora',
            <div className="flex gap-2">
              <div className="flex-1">
                <DatePickerInput
                  value={d.aplicada}
                  onChange={(v) => {
                    set('aplicada', v)
                    if (v === localToday()) {
                      const nowTime = new Date().toTimeString().slice(0, 5)
                      if (d.aplicadaHora > nowTime) set('aplicadaHora', nowTime)
                    }
                  }}
                  max={maxDay}
                />
                {afterExit && exitDay && (
                  <span className="mt-1 block text-xs font-medium text-destructive-700">
                    El animal salió del hato el {fmtDate(exitDay)}: la fecha no puede ser posterior.
                  </span>
                )}
              </div>
              <TimePickerInput
                value={d.aplicadaHora}
                max={
                  d.aplicada === localToday() ? new Date().toTimeString().slice(0, 5) : undefined
                }
                onChange={(val) => {
                  const nowTime = new Date().toTimeString().slice(0, 5)
                  set('aplicadaHora', d.aplicada === localToday() && val > nowTime ? nowTime : val)
                }}
                className="w-28 shrink-0"
              />
            </div>,
            true,
          )

          const fProxima = row(
            'Próxima dosis',
            <div className="flex gap-2">
              <div className="flex-1">
                <DatePickerInput
                  value={d.proxima}
                  onChange={(v) => set('proxima', v)}
                  className="w-full"
                />
              </div>
              <TimePickerInput
                value={d.proximaHora}
                onChange={(val) => set('proximaHora', val)}
                className="w-28 shrink-0"
              />
            </div>,
          )

          const fNotas = row(
            'Notas',
            <NotesInput
              rows={2}
              maxLength={500}
              placeholder="Ej. Se aplicó después del ordeño"
              value={d.notas}
              onChange={(e) => set('notas', e.target.value)}
            />,
          )

          // Independent of the first dose's result: only the next-dose date and
          // this flag decide whether the record is overdue or due soon.
          const fProximaAplicada = row(
            'Próxima dosis aplicada',
            <CustomSelect
              value={d.proximaAplicada ? 'Sí' : 'No'}
              onChange={(v) => setD((p) => ({ ...p, proximaAplicada: v === 'Sí' }))}
              options={[
                { value: 'No', label: 'No' },
                { value: 'Sí', label: 'Sí' },
              ]}
              disabled={!d.proxima}
            />,
          )

          // Registering discounts the stock once; an edit cannot move it again,
          // so both fields are read-only when editing.
          const fInsumo = row(
            'Insumo usado',
            <>
              <CustomSelect
                value={d.supply_used}
                onChange={(v) => set('supply_used', v)}
                placeholder="Sin descuento de insumo"
                disabled={!!initial}
                searchable
                options={[
                  { value: '', label: 'Sin descuento de insumo' },
                  ...sort(
                    supplyInsumos.map((i) => ({
                      value: i._uuid,
                      label: i.nombre,
                      sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
                    })),
                  ),
                ]}
              />
              {supplyInsumos.length === 0 && (
                <span className="text-xs text-muted-foreground">
                  No hay otros insumos registrados en Insumos.
                </span>
              )}
            </>,
          )

          const fCantidad = row(
            initial
              ? 'Cantidad descontada'
              : `Cantidad a descontar${d.supply_used && !d.quantity_used ? ' *' : ''}`,
            <NumberInput
              bare
              className={cn(
                fldCls,
                (!d.supply_used || !!initial) && 'opacity-50 cursor-not-allowed',
              )}
              placeholder={initial ? '-' : 'Ej. 5'}
              decimals={QTY_DECIMALS}
              disabled={!d.supply_used || !!initial}
              value={d.quantity_used}
              onValueChange={(nv) => set('quantity_used', nv)}
            />,
          )

          const fHoras = row(
            'Horas de trabajo',
            <NumberInput
              bare
              className={fldCls}
              placeholder="Ej. 2,5"
              decimals={2}
              value={d.horas}
              onValueChange={(nv) => set('horas', nv)}
            />,
            true,
          )

          const fCosto = row(
            'Costo extra (COP)',
            <>
              <NumberInput
                bare
                className={fldCls}
                placeholder="0"
                value={d.treatment_cost}
                onValueChange={(nv) => set('treatment_cost', nv)}
              />
              <span className="text-xs text-muted-foreground">
                Mano de obra u otros gastos. Escribe 0 si no hubo. El producto consumido se suma
                aparte.
              </span>
            </>,
            true,
          )

          const fResultado = row(
            'Resultado de la dosis aplicada',
            <CustomSelect
              value={d.resultado}
              onChange={(v) => set('resultado', v as Resultado)}
              options={(initial?.resultado === 'pendiente'
                ? [...RESULTADOS, 'pendiente' as Resultado]
                : RESULTADOS
              ).map((r) => ({
                value: r,
                label:
                  r === 'reacción' ? 'Reacción adversa' : r.charAt(0).toUpperCase() + r.slice(1),
              }))}
            />,
            true,
          )

          const fields = orderFormFields<VacFieldKey>(VAC_FIELD_ORDER, {
            // Like the other modules, the code is only shown once the system assigned it.
            id: initial?.id
              ? row(
                  'Código',
                  <Input
                    className="font-mono"
                    disabled
                    readOnly
                    disabledTip="Este valor lo asigna el sistema y no se puede editar."
                    value={initial.id}
                  />,
                )
              : null,
            animal: fAnimal,
            tipo: fTipo,
            detalle: isVac
              ? fVacuna
              : isTrat
                ? fMedicamento
                : d.tipo === 'revision'
                  ? fHallazgos
                  : fEstado,
            aplicada: fFecha,
            sede: fLugar,
            proxima: withProduct ? fProxima : null,
            dosis: withProduct ? (
              <>
                {fDosis}
                {fDescuento}
              </>
            ) : null,
            insumo: withProduct ? (
              <>
                {fInsumo}
                {fCantidad}
              </>
            ) : null,
            lote: isVac ? fLote : null,
            resultado: withProduct ? fResultado : null,
            estadoProxima: isVac ? fProximaAplicada : null,
            veterinario: fVet,
            horas: fHoras,
            aplicadaPor: fAplicadaPor,
            treatment_cost: fCosto,
            notas: fNotas,
            created_at: row(
              'Fecha de creación',
              <CreatedAtValue id="health-created-at" createdAt={initial?.createdAt} />,
            ),
          })
          return (
            <>
              <FormGrid>
                {fields.map((f, i) => (
                  <React.Fragment key={i}>{f}</React.Fragment>
                ))}
              </FormGrid>
              {initial && d.supply_used && (
                <p className="mt-3 text-xs text-muted-foreground">
                  El insumo y la cantidad se descontaron al registrar la vacunación y no cambian al
                  editarla. Si necesitas corregir el stock, ajústalo en Insumos.
                </p>
              )}
              <p className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
                <span className="text-destructive font-medium">*</span> Los campos marcados con
                asterisco son obligatorios.
              </p>
            </>
          )
        })()}
      </div>
      <div className="flex justify-end gap-2 px-4 py-4 md:px-6 border-t border-border shrink-0 max-md:[&>button]:flex-1">
        <CancelButton onClick={onCancel} />
        <SaveButton
          disabled={!valid || (!!initial && !isDirty)}
          onClick={() =>
            valid &&
            onSave({
              ...d,
              aplicada: d.aplicada
                ? d.aplicadaHora
                  ? `${d.aplicada}T${d.aplicadaHora}:00`
                  : `${d.aplicada}T00:00:00`
                : d.aplicada,
              dosis: withProduct ? (doseNum ?? 0) : 0,
              proxima: withProduct ? d.proxima : '',
              proximaAplicada: withProduct && !!d.proxima && d.proximaAplicada,
              dose_supply: productSupply?._uuid ?? null,
              aplicadaPor: d.aplicadaPor || null,
              horas: d.horas.trim() === '' ? null : Number(d.horas.replace(',', '.')),
              treatment_cost: d.treatment_cost === '' ? null : Number(d.treatment_cost),
              supply_used: d.supply_used || null,
              quantity_used: d.quantity_used === '' ? null : quantityFromClean(d.quantity_used),
              is_expired: isNextDoseExpired({
                proxima: d.proxima,
                proximaAplicada: d.proximaAplicada,
              }),
              is_due_soon: isNextDoseDueWithin(
                { proxima: d.proxima, proximaAplicada: d.proximaAplicada },
                30,
              ),
            })
          }
        />
      </div>
    </>
  )
}

// ── SaludContent ──────────────────────────────────────────────────────────
function SaludContent() {
  const { isAdmin, canWrite, canDelete, canImport, canExport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv, csvExportLocked } = useModuleAccess()
  const currentUserId = getCurrentUserUuid()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    action()
  }
  const {
    vacunas: data,
    vets,
    team,
    vetsLoaded,
    loading,
    error: fetchError,
    refetch,
    create,
    update,
    remove,
  } = useSaludAnimal()

  const { animals: animalesRaw, load: loadAnimales, loading: animalesLoading } = useAnimales()
  useEffect(() => {
    loadAnimales('')
  }, [loadAnimales])
  // Unscoped animals from Dexie so Historial can still resolve the name/code of an
  // animal that had a health event in this facility and was later rotated to another.
  const allDbAnimals = useLiveQuery(() => db.animals.filter((r) => !r.deleted_at).toArray(), [])
  const { insumos } = useInsumos()
  const toSimple = (a: {
    _uuid: string
    id: string
    nombre: string
    tipo: string
    raza: string
    salud: string
    facility?: string | null
    ubicacion: string
    exited_at?: string | null
  }): AnimalSimple => ({
    _uuid: a._uuid,
    id: a.id,
    nombre: a.nombre,
    especie: a.tipo,
    raza: a.raza,
    estado: a.salud,
    sede: a.facility ?? null,
    ubicacion: a.ubicacion,
    salida: a.exited_at ?? null,
  })
  const animales: AnimalSimple[] = animalesRaw.map(toSimple)
  const allAnimales: AnimalSimple[] = useMemo(() => {
    if (!allDbAnimals || allDbAnimals.length === 0) return animales
    const byId = new Map(animales.map((a) => [a._uuid, a]))
    for (const raw of allDbAnimals) {
      const mapped = toSimple(animalFromRow(raw as unknown as BackendAnimal))
      if (!byId.has(mapped._uuid)) byId.set(mapped._uuid, mapped)
    }
    return [...byId.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDbAnimals, animalesRaw])

  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [tab, setTab] = useState<Tab>(
    tabParam === 'por-animal' || tabParam === 'historial' ? tabParam : 'alertas',
  )
  useEffect(() => {
    if (tabParam === 'alertas' || tabParam === 'por-animal' || tabParam === 'historial') {
      setTab(tabParam)
    }
  }, [tabParam])
  const [calSyncKey, setCalSyncKey] = useState(0)
  const [porAnimalReset, setPorAnimalReset] = useState(0)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [porAnimalFiltered, setPorAnimalFiltered] = useState(false)
  const [historialReset, setHistorialReset] = useState(0)
  const [historialAnimal, setHistorialAnimal] = useState<AnimalSimple | null>(null)
  const [historialExportRequest, setHistorialExportRequest] = useState(0)
  const [historialFiltered, setHistorialFiltered] = useState(false)
  const [historialExportDisabled, setHistorialExportDisabled] = useState(true)
  const [modal, setModalRaw, finishModal] = useModalHistory<ModalState>()
  const [detailAnimal, setDetailAnimal] = useState<AnimalSimple | null>(null)
  const showToast = useToast()
  const importRows = useCsvImport<VacunaImportRow>({
    module: 'salud',
    noun: { one: 'registro importado', many: 'registros importados' },
    run: importVacunas,
    close: finishModal,
    // Salud Animal reads the local table, so the sync of the flow is what shows the rows.
    refresh: refetch,
  })

  const lockOf = useFacilityLock()
  const rowLock = (r: VacunaRecord) =>
    lockOf(r.sede ?? allAnimales.find((a) => a._uuid === r.animalId)?.sede)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))
  // Arrival from Panel ("Ver en Salud animal") or Animales ("Ir a vacuna pendiente" / "Agregar vacuna").
  // Applying a pending next dose is a new event for the same animal, type and
  // product, never an edit of the old one: the server marks the old dose applied.
  // The animal detail reads its events from the API: edit the device's copy.
  const localRecord = (event: VacunaRecord) => data.find((r) => r._uuid === event._uuid) ?? event
  const openPendingDose = (row: VacunaRecord) =>
    setModal({ kind: 'new', animalId: row.animalId, fromDose: row })

  const arrival = useOpenOnArrival<{
    animalId: string
    action?: 'new' | 'pending'
    vaccineId?: string
  }>()
  const arrivalShown = useRef(false)
  useEffect(() => {
    if (!arrival || arrivalShown.current || loading) return
    const animal = animales.find((a) => a._uuid === arrival.animalId)
    if (!animal) return
    arrivalShown.current = true
    if (arrival.action === 'new') {
      guard(() => setModal({ kind: 'new', animalId: animal._uuid }))
      return
    }
    if (arrival.action === 'pending') {
      const pending =
        (arrival.vaccineId ? data.find((r) => r._uuid === arrival.vaccineId) : undefined) ??
        data
          .filter((r) => r.animalId === animal._uuid && isNextDoseAlert(r))
          .sort((a, b) => a.proxima.localeCompare(b.proxima))[0]
      if (pending) {
        guard(() => openPendingDose(pending))
        return
      }
    }
    setDetailAnimal(animal)
  }, [arrival, animales, data, loading])

  if (loading) return <PageSkeleton label="Cargando salud animal…" cards={3} />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const alertBadge =
    data.filter((r) => isNextDoseExpired(r)).length +
    data.filter((r) => isNextDoseDueWithin(r, 30)).length

  const tabsEl = (
    <Segmented
      value={tab}
      onValueChange={(nv) => {
        setHistorialAnimal(null)
        setTab(nv as Tab)
      }}
      ariaLabel="Secciones de salud animal"
      className="max-lg:w-full max-md:rounded-xl"
    >
      <Segment value="alertas">
        <Icon name="triangle-alert" size={15} />
        Alertas
        {alertBadge > 0 && (
          <span className="ml-1 px-1.5 py-px rounded-full text-[10px] font-bold bg-destructive-700 text-white leading-none">
            {alertBadge}
          </span>
        )}
      </Segment>
      <Segment value="por-animal">
        <Icon name="beef" size={15} />
        Por animal
      </Segment>
      <Segment value="historial">
        <Icon name="history" size={15} />
        Historial
      </Segment>
    </Segmented>
  )

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-6">
      <PageHeader
        title="Salud y sanidad animal"
        subtitle="Vacunaciones, tratamientos, revisiones y cambios de estado de cada animal. El calendario te muestra las próximas dosis y, si el registro usa un insumo, la cantidad se descuenta del inventario."
      />

      <HealthSummaryCards historial={data} animals={animales} />

      <div className="flex flex-col gap-4">
        <div key={tab} className="animate-tc-fade-up">
          {tab === 'alertas' && (
            <AlertasTab
              tabs={tabsEl}
              historial={data}
              animals={animales}
              onDetail={(a) => setDetailAnimal(a)}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              onEdit={(row) => guard(() => openPendingDose(row))}
              canWrite={canWrite}
              syncKey={calSyncKey}
            />
          )}
          {tab === 'historial' && (
            <HistorialTab
              tabs={tabsEl}
              actions={
                <ModuleActions
                  onClearFilters={() => setHistorialReset((k) => k + 1)}
                  hasActiveFilter={historialFiltered}
                  exportLocked={csvExportLocked}
                  onExport={
                    canExportCsv ? () => setHistorialExportRequest((k) => k + 1) : undefined
                  }
                  exportDisabled={historialExportDisabled}
                />
              }
              historial={data}
              animals={allAnimales}
              // The team, so a non-vet "Aplicada por" is named too.
              vets={team.length ? team : vets}
              rowLock={rowLock}
              canExportCsv={canExportCsv}
              canExport={canExport}
              isBlocked={isBlocked}
              isReadOnly={isReadOnly}
              onBlocked={() => setBlockModal(true)}
              onPastDue={() => setPastDueModal(true)}
              onToast={showToast}
              resetKey={historialReset}
              exportRequestKey={historialExportRequest}
              onHasFilter={setHistorialFiltered}
              onExportDisabledChange={setHistorialExportDisabled}
              initialAnimal={historialAnimal}
            />
          )}
          {tab === 'por-animal' && (
            <PorAnimalTab
              tabs={tabsEl}
              actions={
                <ModuleActions
                  onClearFilters={() => setPorAnimalReset((k) => k + 1)}
                  hasActiveFilter={porAnimalFiltered}
                  onImport={
                    canImport && canImportCsv
                      ? () => guard(() => setModal({ kind: 'import' }))
                      : undefined
                  }
                  createLabel="Agregar vacuna"
                  createIcon="syringe"
                  createRequirement="vet"
                  createMissing={vetsLoaded && vets.length === 0}
                  onCreate={canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined}
                />
              }
              resetKey={porAnimalReset}
              onHasFilter={setPorAnimalFiltered}
              historial={data}
              animals={animales}
              vets={vets}
              animalesLoading={animalesLoading}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              canWrite={canWrite}
              onDetail={(a) => setDetailAnimal(a)}
              onHistory={(a) => {
                setHistorialAnimal(a)
                setTab('historial')
              }}
            />
          )}
        </div>
      </div>
      {/* end sticky section */}

      {/* Modals */}
      {modal && modal.kind === 'import' && (
        <ModalOverlay flush onClose={() => setModal(null)}>
          <VacunasImportModal
            animals={animalesRaw.map((a) => ({
              code: a.id,
              name: a.nombre,
              facility: a.facility,
              exitedAt: a.exited_at ?? null,
            }))}
            insumos={insumos}
            vets={vets.map((v) => ({
              id: v._uuid,
              name: v.nombre,
              email: v.correo,
              position: v.position,
            }))}
            onCancel={() => setModal(null)}
            onImport={importRows}
          />
        </ModalOverlay>
      )}

      {modal && modal.kind === 'delete' && (
        <DeleteConfirmModal
          title="¿Eliminar este registro?"
          question={
            <>
              Se eliminará {TIPO_EVENTO_LABEL[modal.row.tipo ?? 'vacunacion'].toLowerCase()}{' '}
              {modal.row.vacuna && <strong>{modal.row.vacuna}</strong>} de{' '}
              {animalById(modal.row.animalId, animales).nombre}, del{' '}
              {fmtDateTime(modal.row.aplicada)}. Esta acción no se puede deshacer.
            </>
          }
          guidance="El stock que descontó vuelve al insumo y, si dio la próxima dosis de otra vacunación, esa dosis queda pendiente otra vez."
          busy={deleteBusy}
          onCancel={() => setModal(null)}
          onConfirm={async () => {
            setDeleteBusy(true)
            try {
              await remove(modal.row._uuid)
              finishModal()
              showToast('Registro eliminado')
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            } finally {
              setDeleteBusy(false)
            }
          }}
        />
      )}

      {modal &&
        modal.kind !== 'import' &&
        modal.kind !== 'delete' &&
        createPortal(
          <ModalLayer
            className="z-50 md:p-6 bg-primary-900/40"
            onBackdropClick={() => setModal(null)}
          >
            <div
              className="bg-white md:rounded-2xl shadow-xl w-full md:max-w-[560px] h-full md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {(modal.kind === 'new' || modal.kind === 'edit') && (
                <VacunaForm
                  initial={modal.kind === 'edit' ? modal.row : undefined}
                  defaultAnimalId={modal.kind === 'new' ? modal.animalId : undefined}
                  fromDose={modal.kind === 'new' ? modal.fromDose : undefined}
                  records={data}
                  animals={animales}
                  vets={vets}
                  team={team}
                  isAdmin={isAdmin}
                  currentUserId={currentUserId}
                  insumos={insumos}
                  onCancel={() => setModal(null)}
                  onSave={async (r) => {
                    if (modal.kind === 'new') {
                      let result: Awaited<ReturnType<typeof create>>
                      try {
                        result = await create(r)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                        return
                      }
                      // From here the record exists, on the server or in the
                      // outbox: the modal closes, or saving again would register
                      // the vaccination twice.
                      setCalSyncKey((k) => k + 1)
                      // The POST (or the /sync/ push) discounts both the extra
                      // `supply_used` and the product dose (`dose_supply`, converted
                      // to the stock's unit) and leaves the movements: the client
                      // never calls decrease-stock for them.
                      const data = result?.success ? result.data : null
                      const decreased = supplyDecreasedOf(data)
                      const doseDecreased = supplyDecreasedOf(
                        data && typeof data === 'object'
                          ? {
                              supply_decreased: (data as { dose_decreased?: unknown })
                                .dose_decreased,
                            }
                          : null,
                      )
                      finishModal()
                      const animalName = animalById(r.animalId, animales).nombre
                      const label = TIPO_EVENTO_LABEL[r.tipo ?? 'vacunacion']
                      if (result?.offline) {
                        showToast(
                          `${label} de ${animalName} ${eventParticiple(label, 'guardad')} sin conexión. Se enviará al reconectar.`,
                        )
                      } else {
                        showToast(
                          eventCreatedMessage(
                            label,
                            animalName,
                            [doseDecreased, decreased],
                            insumos,
                          ),
                        )
                      }
                    } else {
                      try {
                        await update(r, isAdmin)
                        finishModal()
                        showToast('Registro actualizado')
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                      }
                    }
                  }}
                />
              )}
            </div>
          </ModalLayer>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}

      {/* ── Detail modal ──────────────────────────────────────────────── */}
      {/* Hidden, not closed, under a modal opened from it: leaving that modal shows it again. */}
      {detailAnimal &&
        !modal &&
        (() => {
          const fullAnimal = animalesRaw.find((a) => a._uuid === detailAnimal._uuid)
          if (!fullAnimal) return null
          return (
            <AnimalDetailModal
              animal={fullAnimal}
              motherName={
                fullAnimal.madre
                  ? animalesRaw.find((a) => a._uuid === fullAnimal.madre)?.nombre
                  : undefined
              }
              motherId={
                fullAnimal.madre
                  ? animalesRaw.find((a) => a._uuid === fullAnimal.madre)?.id
                  : undefined
              }
              isOpen={!!detailAnimal}
              onClose={() => setDetailAnimal(null)}
              onGoToPendingVaccine={
                canWrite
                  ? (vaccine) => {
                      setDetailAnimal(null)
                      guard(() => openPendingDose(vaccine))
                    }
                  : undefined
              }
              onRegisterVaccine={
                canWrite
                  ? () => {
                      setDetailAnimal(null)
                      guard(() => setModal({ kind: 'new', animalId: detailAnimal._uuid }))
                    }
                  : undefined
              }
              onEditEvent={
                canWrite
                  ? (event) => {
                      setDetailAnimal(null)
                      guard(() => setModal({ kind: 'edit', row: localRecord(event) }))
                    }
                  : undefined
              }
              onDeleteEvent={
                canDelete
                  ? (event) => {
                      setDetailAnimal(null)
                      guard(() => setModal({ kind: 'delete', row: localRecord(event) }))
                    }
                  : undefined
              }
            />
          )
        })()}

      {canWrite && tab === 'por-animal' && (
        <Button
          variant="primary"
          size="fab"
          iconLeft={<Icon name="syringe" size={20} />}
          className="fixed bottom-[102px] right-4 z-20 md:hidden"
          onClick={() => guard(() => setModal({ kind: 'new' }))}
        >
          Agregar vacuna
        </Button>
      )}
    </div>
  )
}

// ── Export ────────────────────────────────────────────────────────────────
export function SaludAnimalPage() {
  return (
    <AppLayout activeNav="salud">
      <SaludContent />
    </AppLayout>
  )
}
