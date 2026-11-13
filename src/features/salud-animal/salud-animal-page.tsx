import { isMissing } from '@/lib/requiredFields'
import { ListSkeleton, PageSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS, type FacilityLock } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { ModalOverlay } from '@/components/molecules/modal-shell'
import type { CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { VacunasImportModal } from './saludImport'
import { DOSE_UNITS as UNIDADES } from './types'
import { syncAfterImport } from '@/lib/afterImport'
import { QTY_DECIMALS, fmtQty, quantityFromClean } from '@/lib/quantity'
import {
  NEXT_DOSE_LABEL,
  isNextDoseDueWithin,
  isNextDoseExpired,
  nextDoseState,
  type NextDoseState,
} from './doseStatus'
import { buildAnimalSummary } from './animalSummary'
import { colMinWidth } from '@/lib/tableWidths'
import { ThSortable, type ColFilterVal, type RangeFilter } from '@/components/shared/SortableTh'
import { AnimalTypeIcon } from '@/components/ui/animal-type-icon'
import { HealthSummaryCards } from '@/components/SaludAnimal/HealthSummaryCards'
import { ClearFiltersButton } from '@/components/molecules/module-actions'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { NumberInput } from '@/components/ui/number-input'
import { createPortal } from 'react-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { Pagination } from '@/components/shared/Pagination'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Badge } from '@/components/ui/badge'
import { IconButton } from '@/components/ui/icon-button'
import { EmptyState } from '@/components/molecules/empty-state'
import { PageHeader } from '@/components/molecules/page-header'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { SearchField } from '@/components/molecules/search-field'
import { cn } from '@/lib/utils'
import type { VacunaRecord, AnimalSimple, TipoEvento } from '@/features/salud-animal/types'
import { TIPO_EVENTO_LABEL } from '@/features/salud-animal/types'
import type { Usuario } from '@/features/usuarios/types'
import { useSaludAnimal } from '@/hooks/useSaludAnimal'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { useAnimales } from '@/hooks/useAnimales'
import { useInsumos } from '@/hooks/useInsumos'
import { useFacilities } from '@/hooks/useFacilities'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { ColumnHeads, DataHead, FilterBackdrop } from '@/components/shared/DataTable'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { fetchWithAuth } from '@/services/auth'
import {
  supplyDecreasedOf,
  doseStockDiscount,
  importVacunas,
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
import { ExportButton } from '@/components/shared/ExportButton'
import { ModuleActions } from '@/components/molecules/module-actions'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { triggerDownload } from '@/lib/csv'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'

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
  | { kind: 'new'; animalId?: string }
  | { kind: 'edit'; row: VacunaRecord }
  | { kind: 'delete'; row: VacunaRecord }
  | { kind: 'import' }

// ── Constants ─────────────────────────────────────────────────────────────
const _n = new Date()
const _pad = (n: number) => String(n).padStart(2, '0')
const TODAY_ISO = `${_n.getFullYear()}-${_pad(_n.getMonth() + 1)}-${_pad(_n.getDate())}`
const TODAY = new Date(TODAY_ISO + 'T00:00:00')

/** Outcome of the applied dose. A legacy 'pendiente' record keeps showing it, but is not offered. */
const RESULTADOS: Resultado[] = ['exitoso', 'reacción']

// ── Helpers ───────────────────────────────────────────────────────────────
function fmtDate(iso: string): string {
  if (!iso || iso === '-') return '-'
  const d = parseISO(iso)
  if (!d) return '-'
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

function eventCreatedMessage(
  label: string,
  animalName: string,
  discounts: (SupplyDecreased | null)[],
  insumos: Insumo[],
): string {
  const base = `${label} de ${animalName} registrada`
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
  return Math.round((dt.getTime() - TODAY.getTime()) / 86_400_000)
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
    <section className={TAB_CARD}>
      <TabCardHeader tabs={tabs} />
      <div className="lg:p-4">
        <AlertasBody {...props} />
      </div>
    </section>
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
          <EmptyState icon={<Icon name="circle-check" size={36} className="text-success" />}>
            <p className="text-base font-semibold text-foreground">Sin alertas activas</p>
            <p>No hay vacunas vencidas ni próximas en los próximos 30 días.</p>
          </EmptyState>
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
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4 lg:p-4 lg:border-b lg:border-border">
      <div className="flex flex-wrap items-center gap-2 max-lg:order-first">{left}</div>
      <div className="lg:justify-self-center">{tabs}</div>
      <div className="flex flex-wrap items-center justify-end gap-2">{right}</div>
    </div>
  )
}

const TAB_CARD =
  'flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden'

// ── HistorialTab ──────────────────────────────────────────────────────────
function HistorialTab({
  historial,
  animals,
  vets,
  tabs,
  onEdit,
  onDelete,
  canWrite,
  canDelete,
  canExportCsv,
  canExport,
  isBlocked,
  isReadOnly,
  onBlocked,
  onPastDue,
  rowLock = () => null,
  onToast,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
  tabs: React.ReactNode
  onEdit: (r: VacunaRecord) => void
  onDelete: (r: VacunaRecord) => void
  canWrite?: boolean
  canDelete?: boolean
  canExportCsv?: boolean
  canExport?: boolean
  isBlocked?: boolean
  isReadOnly?: boolean
  onBlocked?: () => void
  onPastDue?: () => void
  rowLock?: (r: VacunaRecord) => FacilityLock | null
  onToast?: (text: string, kind?: 'ok' | 'error') => void
}) {
  const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [exportBusy, setExportBusy] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const { facilities } = useFacilities()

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

  const searched = useMemo(() => {
    const rows = [...historial].sort((a, b) => b.aplicada.localeCompare(a.aplicada))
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
  }, [historial, q, animalMap])

  const columns = useMemo(
    () => [
      col<VacunaRecord>({
        key: 'animal',
        label: 'Animal',
        filter: 'text',
        value: (r) => {
          const a = animalMap.get(r.animalId)
          return a ? `${a.nombre} ${a.id}` : ''
        },
      }),
      col<VacunaRecord>({ key: 'tipo', label: 'Tipo', filter: 'multi', value: tipoOf }),
      col<VacunaRecord>({
        key: 'detalle',
        label: 'Vacuna / detalle',
        filter: 'text',
        value: detalleOf,
      }),
      col<VacunaRecord>({
        key: 'aplicada',
        label: 'Fecha',
        filter: 'daterange',
        value: (r) => r.aplicada,
        maxDate: TODAY_ISO,
      }),
      col<VacunaRecord>({ key: 'sede', label: 'Sede', filter: 'multi', value: sedeOf }),
      col<VacunaRecord>({
        key: 'ubicacion',
        label: 'Ubicación',
        filter: 'text',
        value: (r) => r.ubicacion ?? '',
      }),
      col<VacunaRecord>({
        key: 'proxima',
        label: 'Próxima dosis',
        filter: 'daterange',
        value: (r) => r.proxima || null,
      }),
      col<VacunaRecord>({
        key: 'dosis',
        label: 'Dosis',
        filter: 'range',
        rangeDecimals: QTY_DECIMALS,
        value: (r) => (withDose(r) ? r.dosis : null),
      }),
      col<VacunaRecord>({
        key: 'resultado',
        label: 'Resultado',
        filter: 'multi',
        value: (r) => (withDose(r) ? (RESULT_LABEL[r.resultado] ?? r.resultado) : ''),
      }),
      col<VacunaRecord>({
        key: 'estadoProxima',
        label: 'Estado próxima dosis',
        filter: 'multi',
        value: (r) => {
          const st = nextDoseState(r)
          return st === 'sin-fecha' ? '' : NEXT_DOSE_LABEL[st]
        },
      }),
      col<VacunaRecord>({
        key: 'veterinario',
        label: 'Veterinario',
        filter: 'multi',
        value: (r) => vetMap.get(r.veterinario) ?? '',
      }),
      col<VacunaRecord>({
        key: 'costo',
        label: 'Costo total',
        filter: 'range',
        value: (r) => r.total_cost ?? r.treatment_cost ?? null,
      }),
      plainCol<VacunaRecord>('notas', 'Notas'),
      plainCol<VacunaRecord>('acciones', 'Acciones', 'right'),
    ],
    [animalMap, vetMap, sedeOf],
  )
  const table = useTableControls(searched, columns)
  const filtered = table.rows

  useEffect(() => {
    setPage(1)
  }, [q, table.filters])

  const clearAll = () => {
    setQ('')
    table.reset()
  }

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)
  const hasActions = canWrite || canDelete

  const RESULTADO_TONE: Record<string, 'success' | 'error' | 'neutral'> = {
    exitoso: 'success',
    reacción: 'error',
    pendiente: 'neutral',
  }

  const exportButton = canExportCsv && (
    <ExportButton
      disabled={filtered.length === 0 || exportBusy}
      onClick={async () => {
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
        // Same request/check/consume flow for every role, admin
        // included: skipping it for admins meant an admin's export
        // never touched the backend at all (audit 2.13 follow-up).
        setExportBusy(true)
        const { approved, id } = await checkExportApproval('salud')
        setExportBusy(false)
        if (!approved) {
          setShowExportReq(true)
          return
        }
        triggerDownload(
          `salud_animal_${new Date().toISOString().slice(0, 10)}.csv`,
          vacunasToCSV(filtered, animals, vets, facilityMap),
        )
        onToast?.(`Exportadas ${filtered.length} filas a CSV`)
        logCsvActivity('exportacion', 'salud', filtered.length)
        if (id) consumeExportApproval(id)
      }}
    />
  )

  const noResults = (
    <>
      <p className="text-base font-semibold mb-1">Sin resultados</p>
      <ClearFiltersButton size="sm" className="mt-2" onClick={clearAll} />
    </>
  )

  return (
    <section className={TAB_CARD}>
      <FilterBackdrop controls={table} />
      <TabCardHeader
        tabs={tabs}
        left={
          <SearchField
            className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl"
            placeholder="Buscar animal o vacuna…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        }
        right={exportButton}
      />

      {historial.length === 0 ? (
        <EmptyState icon={<Icon name="syringe" size={36} className="text-muted-foreground/40" />}>
          <p className="text-base font-semibold text-foreground">No hay eventos registrados</p>
          <p>Registra el primero desde la pestaña Por animal.</p>
        </EmptyState>
      ) : (
        <>
          <p className="text-xs text-muted-foreground shrink-0 lg:px-4 lg:pt-3">
            {filtered.length !== historial.length
              ? `${filtered.length} de ${historial.length} registros`
              : `${historial.length} ${historial.length === 1 ? 'registro' : 'registros'} en total`}
          </p>

          {/* Mobile cards */}
          <div className="lg:hidden space-y-3">
            {filtered.length === 0 ? (
              <div className="py-16 text-center text-sm text-muted-foreground">{noResults}</div>
            ) : (
              paginated.map((r) => {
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
                    {hasActions && (
                      <div className="flex gap-2 pt-2 border-t border-border">
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            iconLeft={<Icon name="pencil" size={14} />}
                            className="flex-1 max-md:min-h-12"
                            onClick={() => onEdit(r)}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <DeleteButton
                            size="sm"
                            className="flex-1 max-md:min-h-12"
                            onClick={() => onDelete(r)}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </div>

          {/* Desktop table */}
          <div className="hidden lg:flex lg:flex-col flex-1 min-h-0">
            <div className="overflow-auto flex-1 min-h-0">
              <table className="w-full border-collapse text-sm">
                <DataHead>
                  <ColumnHeads
                    columns={columns}
                    controls={table}
                    skip={hasActions ? [] : ['acciones']}
                  />
                </DataHead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length}
                        className="px-4 py-16 text-center text-sm text-muted-foreground"
                      >
                        {noResults}
                      </td>
                    </tr>
                  ) : (
                    paginated.map((r) => {
                      const a = animalMap.get(r.animalId)
                      const proxRel = r.proximaAplicada ? null : relDays(r.proxima)
                      const dose = withDose(r)
                      return (
                        <tr
                          key={r._uuid}
                          {...lockedRowProps(rowLock(r))}
                          className={cn(
                            'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
                            rowLock(r) && LOCKED_ROW_CLASS,
                          )}
                        >
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-foreground">{a?.nombre ?? '-'}</p>
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">
                              {a?.id ?? '-'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">{tipoOf(r)}</td>
                          <td className="px-4 py-3.5 font-medium max-w-[260px]">
                            <span className="inline-flex items-center gap-0 break-words">
                              {detalleOf(r) || '-'}
                              <DirtyIndicator isDirty={r._dirty} />
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {fmtDateTime(r.aplicada)}
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {sedeOf(r) || '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {r.ubicacion || '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            <span
                              className={cn(
                                proxRel?.kind === 'overdue' && 'text-destructive-700 font-semibold',
                                (proxRel?.kind === 'today' || proxRel?.kind === 'tomorrow') &&
                                  'text-warning-700 font-semibold',
                              )}
                            >
                              {fmtDate(r.proxima)}
                              {proxRel && (
                                <span className="block text-[10px] font-normal opacity-70">
                                  {proxRel.text}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                            {dose ? `${fmtQty(r.dosis)} ${r.unidad}` : '-'}
                          </td>
                          <td className="px-4 py-3.5">
                            {dose ? (
                              <Badge tone={RESULTADO_TONE[r.resultado] ?? 'neutral'}>
                                {RESULT_LABEL[r.resultado] ?? r.resultado}
                              </Badge>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-4 py-3.5">{dose ? <NextDoseBadge r={r} /> : '-'}</td>
                          <td className="px-4 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
                            {vetMap.get(r.veterinario) ?? '-'}
                          </td>
                          <td className="px-4 py-3.5 text-sm text-right whitespace-nowrap">
                            {fmtCOP(r.total_cost ?? r.treatment_cost)}
                          </td>
                          <td className="px-4 py-3.5 text-sm text-muted-foreground max-w-[240px] break-words">
                            {r.notas || '-'}
                          </td>
                          {hasActions && (
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              {canWrite && (
                                <IconButton
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Editar"
                                  title="Editar"
                                  onClick={() => onEdit(r)}
                                >
                                  <Icon name="pencil" size={15} />
                                </IconButton>
                              )}
                              {canDelete && (
                                <IconButton
                                  variant="ghost"
                                  size="sm"
                                  aria-label="Eliminar"
                                  title="Eliminar"
                                  className="text-destructive enabled:hover:bg-destructive-100 enabled:hover:text-destructive"
                                  onClick={() => onDelete(r)}
                                >
                                  <Icon name="trash-2" size={15} />
                                </IconButton>
                              )}
                            </td>
                          )}
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={setPageSize}
            />
          </div>
        </>
      )}

      {showExportReq && (
        <ExportRequestModal
          module="salud"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}
    </section>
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
  animalesLoading,
  onNew,
  canWrite,
  onDetail,
  tabs,
  resetKey = 0,
  onHasFilter,
}: {
  historial: VacunaRecord[]
  animals: AnimalSimple[]
  animalesLoading?: boolean
  onNew: (animalId?: string) => void
  canWrite?: boolean
  onDetail: (a: AnimalSimple) => void
  tabs: React.ReactNode
  /** Bumped by the page header's Limpiar filtros: clears this tab's search and filters. */
  resetKey?: number
  onHasFilter?: (active: boolean) => void
}) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setColFilters] = useState<Record<string, ColFilterVal>>({})
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [openFilter, setOpenFilter] = useState<string | null>(null)

  useEffect(() => {
    setPage(1)
  }, [q])

  const base = useMemo(() => animals.filter((a) => a.estado !== 'Fallecido'), [animals])

  const especieOpts = useMemo(
    () => [...new Set(base.map((a) => a.especie))].filter(Boolean).sort(),
    [base],
  )
  const razaOpts = useMemo(
    () => [...new Set(base.map((a) => a.raza).filter(Boolean))].sort(),
    [base],
  )
  const estadoOpts = useMemo(
    () => [...new Set(base.map((a) => a.estado))].filter(Boolean).sort(),
    [base],
  )
  const summaries = useMemo(
    () => new Map(base.map((a) => [a._uuid, buildAnimalSummary(a, historial)])),
    [base, historial],
  )
  const vacunaOpts = useMemo(
    () =>
      [...new Set([...summaries.values()].map((s) => s.proximaVacuna ?? ''))]
        .filter(Boolean)
        .sort(),
    [summaries],
  )
  const responsableOpts = useMemo(
    () => [...new Set([...summaries.values()].map((s) => s.responsable))].filter(Boolean).sort(),
    [summaries],
  )

  const setColFilter = (col: string, val: ColFilterVal) =>
    setColFilters((f) => ({ ...f, [col]: val }))

  const onSort = (k: string) => {
    if (sortKey === k) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(k)
      setSortDir('asc')
    }
  }

  const filtered = useMemo(() => {
    let rows = base.map((a) => ({ a, s: summaries.get(a._uuid)! }))
    if (q) {
      const t = q.toLowerCase()
      rows = rows.filter(
        ({ a }) =>
          a.nombre.toLowerCase().includes(t) ||
          a.id.toLowerCase().includes(t) ||
          a.especie.toLowerCase().includes(t),
      )
    }
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && val.length === 0)) continue
      if (typeof val === 'string' && !val.trim()) continue
      rows = rows.filter(({ a, s }) => {
        switch (col) {
          case 'nombre':
            return a.nombre.toLowerCase().includes((val as string).toLowerCase())
          case 'especie':
            return (val as string[]).includes(a.especie)
          case 'raza':
            return (val as string[]).includes(a.raza ?? '')
          case 'estado':
            return (val as string[]).includes(a.estado)
          case 'aplicadas':
          case 'vencidas': {
            const n = s[col]
            const nr = val as RangeFilter
            if (nr.min !== '' && n < Number(nr.min)) return false
            if (nr.max !== '' && n > Number(nr.max)) return false
            return true
          }
          case 'proximaVacuna':
            return (val as string[]).includes(s.proximaVacuna ?? '')
          case 'responsable':
            return (val as string[]).includes(s.responsable)
          case 'proxima': {
            const dr = val as RangeFilter
            if (!dr.min && !dr.max) return true
            const d = s.proxima ?? ''
            if (!d) return false
            if (dr.min && d < dr.min) return false
            if (dr.max && d > dr.max) return false
            return true
          }
          default:
            return true
        }
      })
    }
    rows.sort((x, y) => {
      let av: string | number = x.a.nombre
      let bv: string | number = y.a.nombre
      switch (sortKey) {
        case 'nombre':
          av = x.a.nombre
          bv = y.a.nombre
          break
        case 'especie':
          av = x.a.especie
          bv = y.a.especie
          break
        case 'raza':
          av = x.a.raza ?? ''
          bv = y.a.raza ?? ''
          break
        case 'estado':
          av = x.a.estado
          bv = y.a.estado
          break
        case 'aplicadas':
        case 'vencidas':
          av = x.s[sortKey]
          bv = y.s[sortKey]
          break
        case 'responsable':
          av = x.s.responsable
          bv = y.s.responsable
          break
        case 'proximaVacuna':
          av = x.s.proximaVacuna ?? ''
          bv = y.s.proximaVacuna ?? ''
          break
        case 'proxima':
          av = x.s.proxima ?? ''
          bv = y.s.proxima ?? ''
          break
      }
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'es')
      return sortDir === 'asc' ? cmp : -cmp
    })
    return rows.map(({ a }) => a)
  }, [base, q, colFilters, summaries, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)
  const hasFilter =
    !!q ||
    Object.values(colFilters).some((v) => {
      if (v == null || v === '') return false
      if (Array.isArray(v)) return v.length > 0
      if (typeof v === 'object') return !!(v as RangeFilter).min || !!(v as RangeFilter).max
      return true
    })

  function clearFilters() {
    setQ('')
    setColFilters({})
  }

  useEffect(() => {
    if (resetKey > 0) clearFilters()
  }, [resetKey])

  useEffect(() => {
    onHasFilter?.(hasFilter)
  }, [hasFilter, onHasFilter])

  return (
    <section className={TAB_CARD}>
      <TabCardHeader
        tabs={tabs}
        left={
          <SearchField
            className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl"
            placeholder="Buscar nombre, código o especie…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        }
      />
      {/* Mobile cards */}
      <div className="lg:hidden space-y-3">
        {animalesLoading && animals.length === 0 ? (
          <ListSkeleton rows={4} label="Cargando animales…" />
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">
            <p className="text-base font-semibold mb-1">Sin resultados</p>
            <p>Ajusta los filtros para ver animales.</p>
            {hasFilter && <ClearFiltersButton size="sm" className="mt-3" onClick={clearFilters} />}
          </div>
        ) : (
          paginated.map((a) => {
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
                    <span className={cn('font-semibold', s.vencidas > 0 && 'text-destructive-700')}>
                      {s.vencidas}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Próxima vacuna</span>
                    <span>{s.proximaVacuna || '-'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Próxima</span>
                    <span
                      className={cn(
                        'text-right',
                        s.hasExpired && 'text-destructive-700 font-semibold',
                        s.hasDueSoon && 'text-warning-700 font-semibold',
                      )}
                    >
                      {fmtDate(s.proxima ?? '')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Responsable</span>
                    <span>{s.responsable || '-'}</span>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex gap-2 pt-2 border-t border-border">
                    <Button
                      variant="outline"
                      size="sm"
                      iconLeft={<Icon name="syringe" size={14} />}
                      className="flex-1 max-md:min-h-12"
                      onClick={() => onNew(a._uuid)}
                    >
                      Vacuna
                    </Button>
                  </div>
                )}
              </div>
            )
          })
        )}
        <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>

      {/* Desktop table */}
      <div className="hidden lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-[35]">
              <tr>
                <ThSortable
                  col="nombre"
                  label="Animal"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="text"
                  filterValue={colFilters['nombre'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="especie"
                  label="Tipo / ID"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={especieOpts}
                  filterValue={colFilters['especie'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="raza"
                  label="Raza"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={razaOpts}
                  filterValue={colFilters['raza'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="estado"
                  label="Estado"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={estadoOpts}
                  filterValue={colFilters['estado'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="aplicadas"
                  label="Vacunas aplicadas"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="range"
                  numeric
                  filterValue={colFilters['aplicadas'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                  className="text-right"
                />
                <ThSortable
                  col="vencidas"
                  label="Vacunas vencidas"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="range"
                  numeric
                  filterValue={colFilters['vencidas'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                  className="text-right"
                />
                <ThSortable
                  col="proximaVacuna"
                  label="Próxima vacuna"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={vacunaOpts}
                  filterValue={colFilters['proximaVacuna'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="proxima"
                  label="Próxima dosis"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="daterange"
                  filterValue={colFilters['proxima'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <ThSortable
                  col="responsable"
                  label="Responsable"
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={onSort}
                  filterKind="multi"
                  filterOpts={responsableOpts}
                  filterValue={colFilters['responsable'] ?? null}
                  onFilterChange={setColFilter}
                  openFilter={openFilter}
                  setOpenFilter={setOpenFilter}
                />
                <th
                  className={cn(
                    'bg-background border-b border-border text-left px-4 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap',
                    colMinWidth('Notas'),
                  )}
                >
                  Notas
                </th>
                <th
                  className={cn(
                    'bg-background border-b border-border text-right px-4 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap',
                    colMinWidth('Acciones'),
                  )}
                >
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {animalesLoading && animals.length === 0 ? (
                <tr>
                  <td colSpan={11}>
                    <ListSkeleton rows={6} label="Cargando animales…" className="px-4" />
                  </td>
                </tr>
              ) : (
                filtered.length === 0 && (
                  <tr>
                    <td colSpan={11}>
                      <div className="py-16 text-center text-sm text-muted-foreground">
                        <p className="text-base font-semibold mb-1">Sin resultados</p>
                        <p>Ajusta los filtros para ver animales.</p>
                        {hasFilter && (
                          <ClearFiltersButton size="sm" className="mt-3" onClick={clearFilters} />
                        )}
                      </div>
                    </td>
                  </tr>
                )
              )}
              {paginated.map((a) => {
                const s = summaries.get(a._uuid)!
                return (
                  <tr
                    key={a._uuid}
                    className="border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]"
                  >
                    <td className="px-4 py-3.5">
                      <span className="flex items-center gap-3">
                        <AnimalTypeIcon tipo={a.especie} />
                        <button
                          type="button"
                          onClick={() => onDetail(a)}
                          className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                        >
                          {a.nombre}
                        </button>
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-sm">
                      <p>{a.especie}</p>
                      <p className="text-xs text-muted-foreground font-mono mt-0.5">{a.id}</p>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{a.raza || '-'}</td>
                    <td className="px-4 py-3.5">
                      <AnimalStateBadge estado={a.estado} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold">{s.aplicadas}</td>
                    <td
                      className={cn(
                        'px-4 py-3.5 text-right font-semibold',
                        s.vencidas > 0 && 'text-destructive-700',
                      )}
                    >
                      {s.vencidas}
                    </td>
                    <td className="px-4 py-3.5 text-sm">{s.proximaVacuna || '-'}</td>
                    <td className="px-4 py-3.5 text-sm whitespace-nowrap">
                      <span
                        className={cn(
                          s.hasExpired && 'text-destructive-700 font-semibold',
                          s.hasDueSoon && 'text-warning-700 font-semibold',
                        )}
                      >
                        {fmtDate(s.proxima ?? '')}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-sm">{s.responsable || '-'}</td>
                    <td className="px-4 py-3.5 text-sm text-muted-foreground max-w-[240px]">
                      {s.notas ? <ExpandableNote note={s.notas} /> : '-'}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {canWrite && (
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label="Nueva vacuna"
                          title="Nueva vacuna"
                          className="text-primary"
                          onClick={() => onNew(a._uuid)}
                        >
                          <Icon name="syringe" size={15} />
                        </IconButton>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          total={filtered.length}
          pageSize={pageSize}
          page={page}
          onPage={setPage}
          onPageSize={setPageSize}
        />
      </div>
    </section>
  )
}

// ── DatePickerInput ───────────────────────────────────────────────────────
const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]
const DAY_NAMES_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do']

function DatePickerInput({
  value,
  onChange,
  max,
  className,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const parsed = value ? new Date(value + 'T12:00:00') : null
  const today = new Date()
  const [viewYear, setVY] = useState(parsed?.getFullYear() ?? today.getFullYear())
  const [viewMonth, setVM] = useState(parsed?.getMonth() ?? today.getMonth())

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    if (parsed) {
      setVY(parsed.getFullYear())
      setVM(parsed.getMonth())
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-dp-drop]') &&
        !(e.target as Element)?.closest('[data-dp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const canGoNext =
    !max ||
    viewYear < parseInt(max.slice(0, 4)) ||
    (viewYear === parseInt(max.slice(0, 4)) && viewMonth < parseInt(max.slice(5, 7)) - 1)
  const prevMonth = () => (viewMonth === 0 ? (setVY((y) => y - 1), setVM(11)) : setVM((m) => m - 1))
  const nextMonth = () => {
    if (!canGoNext) return
    if (viewMonth === 11) {
      setVY((y) => y + 1)
      setVM(0)
    } else {
      setVM((m) => m + 1)
    }
  }
  const firstDow = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const cells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]

  const selectDay = (day: number) => {
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    onChange(`${viewYear}-${mm}-${dd}`)
    setOpen(false)
  }

  const isSelected = (day: number) =>
    parsed?.getFullYear() === viewYear &&
    parsed?.getMonth() === viewMonth &&
    parsed?.getDate() === day
  const isToday = (day: number) =>
    today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
  const isDisabled = (day: number) => {
    if (!max) return false
    const mm = String(viewMonth + 1).padStart(2, '0')
    const dd = String(day).padStart(2, '0')
    return `${viewYear}-${mm}-${dd}` > max
  }
  const display = parsed
    ? `${String(parsed.getDate()).padStart(2, '0')}/${String(parsed.getMonth() + 1).padStart(2, '0')}/${parsed.getFullYear()}`
    : ''

  return (
    <div className="relative">
      <button
        type="button"
        ref={triggerRef}
        data-dp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          className,
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'DD/MM/AAAA'}
        </span>
        <Icon name="calendar" size={15} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-dp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: 280,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <IconButton variant="ghost" size="sm" aria-label="Mes anterior" onClick={prevMonth}>
                <Icon name="chevron-left" size={16} />
              </IconButton>
              <span className="text-sm font-semibold text-foreground select-none">
                {MONTH_NAMES_ES[viewMonth]} {viewYear}
              </span>
              <IconButton variant="ghost" size="sm" aria-label="Mes siguiente" onClick={nextMonth}>
                <Icon name="chevron-right" size={16} />
              </IconButton>
            </div>
            <div className="grid grid-cols-7 px-2 pt-2 pb-0.5">
              {DAY_NAMES_ES.map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-semibold text-muted-foreground py-1 select-none"
                >
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 px-2 pb-2 gap-y-0.5">
              {cells.map((day, i) =>
                day === null ? (
                  <div key={`e-${i}`} />
                ) : (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled(day)}
                    onMouseDown={() => !isDisabled(day) && selectDay(day)}
                    className={cn(
                      'w-8 h-8 mx-auto rounded-full text-xs font-medium flex items-center justify-center transition-colors duration-[100ms] select-none',
                      isSelected(day) && 'bg-primary text-primary-foreground',
                      !isSelected(day) &&
                        isToday(day) &&
                        'border border-primary text-primary font-semibold',
                      !isSelected(day) &&
                        !isToday(day) &&
                        !isDisabled(day) &&
                        'text-foreground hover:bg-muted cursor-pointer',
                      isDisabled(day) && 'text-muted-foreground/30 cursor-not-allowed',
                    )}
                  >
                    {day}
                  </button>
                ),
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── TimePickerInput ───────────────────────────────────────────────────────
function TimePickerInput({
  value,
  onChange,
  max,
  className,
}: {
  value: string
  onChange: (v: string) => void
  max?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const hourRef = useRef<HTMLDivElement>(null)
  const minRef = useRef<HTMLDivElement>(null)

  const [selH, selM] = value ? value.split(':').map(Number) : [null, null]
  const display = value || ''

  const maxH = max ? Number(max.split(':')[0]) : 23
  const maxM = max ? Number(max.split(':')[1]) : 59

  const isHourDisabled = (h: number) => max != null && h > maxH
  const isMinDisabled = (h: number | null, m: number) =>
    max != null && h != null && h === maxH && m > maxM

  const openPicker = () => {
    setRect(triggerRef.current?.getBoundingClientRect() ?? null)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-tp-drop]') &&
        !(e.target as Element)?.closest('[data-tp-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (selH != null && hourRef.current) {
      const btn = hourRef.current.querySelector(`[data-h="${selH}"]`) as HTMLElement | null
      btn?.scrollIntoView({ block: 'center' })
    }
    if (selM != null && minRef.current) {
      const btn = minRef.current.querySelector(`[data-m="${selM}"]`) as HTMLElement | null
      btn?.scrollIntoView({ block: 'center' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const pick = (h: number | null, m: number | null) => {
    const newH = h ?? selH ?? 0
    const newM = m ?? selM ?? 0
    onChange(`${String(newH).padStart(2, '0')}:${String(newM).padStart(2, '0')}`)
  }

  const itemCls = (selected: boolean, disabled: boolean) =>
    cn(
      'w-full text-center text-xs py-1.5 rounded transition-colors duration-[80ms] select-none',
      selected && 'bg-primary text-primary-foreground font-semibold',
      !selected && !disabled && 'text-foreground hover:bg-muted cursor-pointer',
      disabled && 'text-muted-foreground/30 cursor-not-allowed',
    )

  return (
    <div className={cn('relative', className)}>
      <button
        type="button"
        ref={triggerRef}
        data-tp-trigger=""
        onClick={open ? () => setOpen(false) : openPicker}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
        )}
      >
        <span className={display ? 'text-foreground' : 'text-muted-foreground'}>
          {display || 'HH:MM'}
        </span>
        <Icon name="clock" size={15} className="text-muted-foreground shrink-0" />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-tp-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: Math.min(rect.left, window.innerWidth - 168),
              width: 160,
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up"
          >
            <div className="flex border-b border-border">
              <div className="flex-1 text-center text-[11px] font-semibold text-muted-foreground py-1.5 border-r border-border select-none">
                HH
              </div>
              <div className="flex-1 text-center text-[11px] font-semibold text-muted-foreground py-1.5 select-none">
                MM
              </div>
            </div>
            <div className="flex" style={{ height: 180 }}>
              <div
                ref={hourRef}
                className="flex-1 overflow-y-auto border-r border-border px-1 py-1 scrollbar-thin"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <button
                    key={h}
                    type="button"
                    data-h={h}
                    disabled={isHourDisabled(h)}
                    onMouseDown={() => !isHourDisabled(h) && pick(h, null)}
                    className={itemCls(selH === h, isHourDisabled(h))}
                  >
                    {String(h).padStart(2, '0')}
                  </button>
                ))}
              </div>
              <div ref={minRef} className="flex-1 overflow-y-auto px-1 py-1 scrollbar-thin">
                {Array.from({ length: 60 }, (_, m) => (
                  <button
                    key={m}
                    type="button"
                    data-m={m}
                    disabled={isMinDisabled(selH, m)}
                    onMouseDown={() => !isMinDisabled(selH, m) && pick(null, m)}
                    className={itemCls(selM === m, isMinDisabled(selH, m))}
                  >
                    {String(m).padStart(2, '0')}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// ── CustomSelect ─────────────────────────────────────────────────────────
function CustomSelect({
  value,
  onChange,
  options,
  placeholder,
  searchable,
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  options: Array<{ label: string; value: string; sub?: string }>
  placeholder?: string
  searchable?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const selected = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) {
      setSearch('')
      return
    }
    const close = (e: MouseEvent) => {
      if (
        !(e.target as Element)?.closest('[data-csel-drop]') &&
        !(e.target as Element)?.closest('[data-csel-trigger]')
      )
        setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const filtered =
    searchable && search.trim()
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(search.toLowerCase()) ||
            (o.sub ?? '').toLowerCase().includes(search.toLowerCase()),
        )
      : options

  return (
    <div className="relative w-full">
      <button
        type="button"
        ref={triggerRef}
        data-csel-trigger=""
        disabled={disabled}
        onClick={() => {
          setRect(triggerRef.current?.getBoundingClientRect() ?? null)
          setOpen((o) => !o)
        }}
        className={cn(
          'h-10 max-md:h-12 w-full px-3 border border-border rounded-lg text-md bg-white text-left flex items-center justify-between gap-2',
          'transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring cursor-pointer',
          open && 'border-primary ring-[3px] ring-ring',
          disabled && 'opacity-50 cursor-not-allowed bg-muted',
        )}
      >
        <span className={cn('truncate', selected ? 'text-foreground' : 'text-muted-foreground')}>
          {selected?.label ?? placeholder ?? '-'}
        </span>
        <Icon
          name="chevron-down"
          size={14}
          className={cn(
            'text-muted-foreground shrink-0 transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            data-csel-drop=""
            style={{
              position: 'fixed',
              top: rect.bottom + 4,
              left: rect.left,
              width: Math.max(rect.width, 220),
              zIndex: 9999,
            }}
            className="bg-white border border-border rounded-xl shadow-xl overflow-hidden animate-tc-fade-up flex flex-col"
          >
            {searchable && (
              <div className="px-2 pt-2 pb-1 border-b border-border">
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar…"
                  className="w-full h-7 px-2 text-xs border border-border rounded focus:outline-none focus:border-primary bg-muted"
                />
              </div>
            )}
            <div className="max-h-52 overflow-y-auto">
              {filtered.length === 0 && (
                <p className="px-3 py-4 text-xs text-muted-foreground italic text-center">
                  Sin resultados
                </p>
              )}
              {filtered.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onMouseDown={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full px-3 py-2 text-sm text-left cursor-pointer transition-colors duration-[100ms] flex items-center justify-between gap-2',
                    o.value === value
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="truncate">{o.label}</span>
                  {o.sub && <span className="text-xs text-muted-foreground shrink-0">{o.sub}</span>}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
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
  records,
  animals,
  vets,
  onCancel,
  onSave,
  isAdmin,
  currentUserId,
  insumos,
}: {
  initial?: VacunaRecord
  defaultAnimalId?: string
  records: VacunaRecord[]
  animals: AnimalSimple[]
  vets: Usuario[]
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
        }
      : {
          _uuid: '',
          id: nextId(records),
          tipo: 'vacunacion',
          aplicadaPor: '',
          lote: '',
          hallazgos: '',
          estadoNuevo: '',
          medSupply: '',
          animalId: defaultAnimalId ?? animals[0]?._uuid ?? '',
          // The vaccine always comes from Insumos (category Vacuna, with stock).
          vacuna:
            [...insumos]
              .filter((i) => i.categoria === 'Vacuna' && i.cantidad > 0)
              .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))[0]?.nombre ?? '',
          aplicada: TODAY_ISO,
          aplicadaHora: new Date().toTimeString().slice(0, 5),
          dosis: '5',
          unidad: 'ml',
          veterinario: isAdmin ? '' : currentUserId,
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
  const { facilities } = useFacilities()
  const isOnline = useOnlineStatus()
  const place = useEventPlace(d.animalId, d.aplicada, animals, isOnline, initial)
  const sedeName = place.sede
    ? (facilities.find((f) => f.id === place.sede)?.name ?? 'Sede')
    : 'Sin sede'

  const set = (k: keyof VacunaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))

  const isVac = d.tipo === 'vacunacion'
  const isTrat = d.tipo === 'tratamiento'
  const withProduct = isVac || isTrat
  const vacunaInsumos = insumos.filter((i) => i.categoria === 'Vacuna' && i.cantidad > 0)
  const medInsumos = insumos.filter((i) => i.categoria === 'Medicamento')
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

  const valid =
    d.animalId &&
    typeValid &&
    d.aplicada &&
    // The event already happened: a future date is never valid.
    d.aplicada <= TODAY_ISO &&
    !unconvertible &&
    // The treatment cost is required on create (0 is valid); an old record without
    // it stays editable.
    !isMissing(d.treatment_cost, initialRef.current.treatment_cost, !!initial) &&
    d.veterinario &&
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
        {required && <span className="text-destructive ml-0.5">*</span>}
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
          const supplyInsumos = insumos.filter((i) => i.categoria === 'Medicamento')
          const vacunaOptions = sort([
            ...vacunaInsumos.map((i) => ({
              value: i.nombre,
              label: i.nombre,
              sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
            })),
            // An edited record keeps its vaccine even if Insumos no longer has it.
            ...(initial && !vacunaInsumos.some((i) => i.nombre === initial.vacuna)
              ? [{ value: initial.vacuna, label: initial.vacuna }]
              : []),
          ])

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
                disabled={vacunaOptions.length === 0}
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
              disabled={!!initial}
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

          const fMedicamento = row(
            'Medicamento',
            <input
              className={fldCls}
              type="text"
              maxLength={255}
              placeholder="Ej. Ivermectina"
              value={d.vacuna}
              onChange={(e) => set('vacuna', e.target.value)}
            />,
            true,
          )

          const fMedSupply = row(
            'Insumo del medicamento',
            <CustomSelect
              value={d.medSupply}
              onChange={(v) => {
                const sup = medInsumos.find((i) => i._uuid === v)
                setD((p) => ({ ...p, medSupply: v, vacuna: p.vacuna || sup?.nombre || '' }))
              }}
              placeholder="Sin descuento de insumo"
              disabled={!!initial}
              searchable
              options={[
                { value: '', label: 'Sin descuento de insumo' },
                ...sort(
                  medInsumos.map((i) => ({
                    value: i._uuid,
                    label: i.nombre,
                    sub: `${fmtQty(i.cantidad)} ${i.unidad}`,
                  })),
                ),
              ]}
            />,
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
                ...sort(vets.map((v) => ({ value: v._uuid, label: v.nombre }))),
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
                    if (v === TODAY_ISO) {
                      const nowTime = new Date().toTimeString().slice(0, 5)
                      if (d.aplicadaHora > nowTime) set('aplicadaHora', nowTime)
                    }
                  }}
                  max={TODAY_ISO}
                />
              </div>
              <TimePickerInput
                value={d.aplicadaHora}
                max={d.aplicada === TODAY_ISO ? new Date().toTimeString().slice(0, 5) : undefined}
                onChange={(val) => {
                  const nowTime = new Date().toTimeString().slice(0, 5)
                  set('aplicadaHora', d.aplicada === TODAY_ISO && val > nowTime ? nowTime : val)
                }}
                className="w-28 shrink-0"
              />
            </div>,
            true,
          )

          const fProxima = row(
            'Próxima dosis (opcional)',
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
            <textarea
              className={cn(
                'w-full min-h-10 rounded-lg border border-border bg-white px-3 py-2.5 text-md text-foreground',
                'placeholder:text-placeholder field-sizing-content resize-none',
                'focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring max-md:rounded-xl',
              )}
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
            />,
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

          const byType: React.ReactNode[] = isVac
            ? [fVacuna, fDosis, fDescuento, fResultado, fLote, fProxima, fProximaAplicada]
            : isTrat
              ? [fMedicamento, fMedSupply, fDosis, fDescuento, fResultado, fProxima]
              : d.tipo === 'revision'
                ? [fHallazgos]
                : [fEstado]
          const fields = [
            fTipo,
            fAnimal,
            fFecha,
            fVet,
            fAplicadaPor,
            ...byType,
            fCosto,
            ...(withProduct ? [fInsumo, fCantidad] : []),
            fLugar,
            fNotas,
          ].filter(Boolean)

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
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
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
  const { insumos } = useInsumos()
  const animales: AnimalSimple[] = animalesRaw.map((a) => ({
    _uuid: a._uuid,
    id: a.id,
    nombre: a.nombre,
    especie: a.tipo,
    raza: a.raza,
    estado: a.salud,
    sede: a.facility ?? null,
    ubicacion: a.ubicacion,
  }))

  const [tab, setTab] = useState<Tab>('alertas')
  const [calSyncKey, setCalSyncKey] = useState(0)
  const [porAnimalReset, setPorAnimalReset] = useState(0)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [porAnimalFiltered, setPorAnimalFiltered] = useState(false)
  const [modal, setModalRaw] = useState<ModalState | null>(null)
  const [detailAnimal, setDetailAnimal] = useState<AnimalSimple | null>(null)
  const [toast, setToast] = useState<{
    text: string
    kind: 'ok' | 'error'
  } | null>(null)

  const lockOf = useFacilityLock()
  const rowLock = (r: VacunaRecord) =>
    lockOf(animalesRaw.find((a) => a._uuid === r.animalId)?.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  if (loading) return <PageSkeleton label="Cargando salud animal…" cards={3} />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  function showToast(text: string, kind: 'ok' | 'error' = 'ok') {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const alertBadge =
    data.filter((r) => isNextDoseExpired(r)).length +
    data.filter((r) => isNextDoseDueWithin(r, 30)).length

  const tabsEl = (
    <Segmented
      value={tab}
      onValueChange={(nv) => setTab(nv as Tab)}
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
        title="Salud Animal"
        subtitle="Gestiona vacunaciones, tratamientos, revisiones y cambios de estado por animal."
        actions={
          // Like Insumos: the module actions belong to the main tab only.
          tab === 'por-animal' ? (
            <ModuleActions
              onClearFilters={() => setPorAnimalReset((k) => k + 1)}
              hasActiveFilter={porAnimalFiltered}
              onImport={
                canImport && canImportCsv
                  ? () => guard(() => setModal({ kind: 'import' }))
                  : undefined
              }
              createLabel="Nueva vacuna"
              createIcon="syringe"
              onCreate={canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined}
            />
          ) : (
            <ScopeBadge className="self-center" />
          )
        }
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
              onEdit={(row) => guard(() => setModal({ kind: 'edit', row }))}
              canWrite={canWrite}
              syncKey={calSyncKey}
            />
          )}
          {tab === 'historial' && (
            <HistorialTab
              tabs={tabsEl}
              historial={data}
              animals={animales}
              vets={vets}
              onEdit={(row) => guard(() => setModal({ kind: 'edit', row }))}
              onDelete={(row) => guard(() => setModal({ kind: 'delete', row }))}
              rowLock={rowLock}
              canWrite={canWrite}
              canDelete={canDelete}
              canExportCsv={canExportCsv}
              canExport={canExport}
              isBlocked={isBlocked}
              isReadOnly={isReadOnly}
              onBlocked={() => setBlockModal(true)}
              onPastDue={() => setPastDueModal(true)}
              onToast={showToast}
            />
          )}
          {tab === 'por-animal' && (
            <PorAnimalTab
              tabs={tabsEl}
              resetKey={porAnimalReset}
              onHasFilter={setPorAnimalFiltered}
              historial={data}
              animals={animales}
              animalesLoading={animalesLoading}
              onNew={(animalId) => guard(() => setModal({ kind: 'new', animalId }))}
              canWrite={canWrite}
              onDetail={(a) => setDetailAnimal(a)}
            />
          )}
        </div>
      </div>
      {/* end sticky section */}

      {/* Modals */}
      {modal && modal.kind === 'import' && (
        <ModalOverlay flush onClose={() => setModal(null)}>
          <VacunasImportModal
            animals={animalesRaw.map((a) => ({ code: a.id, facility: a.facility }))}
            insumos={insumos}
            onCancel={() => setModal(null)}
            onImport={async (rows): Promise<CsvImportOutcome> => {
              const result = await importVacunas(rows)
              if (result.status === 'VALIDATION_FAILED') return result
              setModal(null)
              // The record has to reach Dexie before it shows anywhere:
              // Salud Animal reads from the local table, not from this
              // response, and the periodic sync could be up to 60s away.
              await syncAfterImport()
              await refetch()
              showToast(
                `${result.created} ${result.created === 1 ? 'registro importado' : 'registros importados'}`,
              )
              logCsvImport('salud', result)
              return { status: 'OK' }
            }}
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
              setModal(null)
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
          <div
            className="fixed inset-0 z-50 flex items-center justify-center md:p-6 bg-primary-900/40"
            onClick={() => setModal(null)}
          >
            <div
              className="bg-white md:rounded-2xl shadow-xl w-full md:max-w-[560px] h-full md:h-auto md:max-h-[calc(100vh-48px)] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {(modal.kind === 'new' || modal.kind === 'edit') && (
                <VacunaForm
                  initial={modal.kind === 'edit' ? modal.row : undefined}
                  defaultAnimalId={modal.kind === 'new' ? modal.animalId : undefined}
                  records={data}
                  animals={animales}
                  vets={vets}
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
                      // outbox: the modal closes whatever the dose discount does,
                      // or saving again would register the vaccination twice.
                      setCalSyncKey((k) => k + 1)
                      // The POST (or the /sync/ push) discounts both the extra
                      // `supply_used` and the product dose (`dose_supply`, converted
                      // to the stock's unit) and leaves the movements: the client
                      // never calls decrease-stock for them.
                      const data = result.success ? result.data : null
                      const decreased = supplyDecreasedOf(data)
                      const doseDecreased = supplyDecreasedOf(
                        data && typeof data === 'object'
                          ? {
                              supply_decreased: (data as { dose_decreased?: unknown })
                                .dose_decreased,
                            }
                          : null,
                      )
                      setModal(null)
                      const animalName = animalById(r.animalId, animales).nombre
                      const label = TIPO_EVENTO_LABEL[r.tipo ?? 'vacunacion']
                      if (result.offline) {
                        showToast(
                          `${label} de ${animalName} guardada sin conexión. Se enviará al reconectar.`,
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
                        setModal(null)
                        showToast('Registro actualizado')
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                      }
                    }
                  }}
                />
              )}
            </div>
          </div>,
          document.body,
        )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}

      {/* ── Detail modal ──────────────────────────────────────────────── */}
      {detailAnimal &&
        (() => {
          const fullAnimal = animalesRaw.find((a) => a._uuid === detailAnimal._uuid)
          if (!fullAnimal) return null
          return (
            <AnimalDetailModal
              animal={fullAnimal}
              isOpen={!!detailAnimal}
              onClose={() => setDetailAnimal(null)}
              actions={
                canWrite ? (
                  <Button
                    variant="primary"
                    size="md"
                    iconLeft={<Icon name="syringe" size={14} />}
                    onClick={() => {
                      setDetailAnimal(null)
                      guard(() => setModal({ kind: 'new', animalId: detailAnimal._uuid }))
                    }}
                  >
                    Nueva vacuna
                  </Button>
                ) : undefined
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
          Nueva vacuna
        </Button>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed right-6 top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-md shadow-lg text-sm text-white',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary-800',
            )}
          >
            <Icon name={toast.kind === 'error' ? 'triangle-alert' : 'check'} size={16} />
            {toast.text}
          </div>
        </div>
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
