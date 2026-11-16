import { commaDecimal } from '@/components/shared/importCommon'
import { useInitialSearch } from '@/hooks/useInitialSearch'
import { useState, useMemo, useEffect, useRef } from 'react'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { FilterButton, type RangeFilter } from '@/components/shared/SortableTh'
import { PageSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { HerramientasImportModal } from './herramientasImport'
import { TOOL_FIELD_ORDER, TOOL_IMPORT_HEADERS, type ToolFieldKey } from './importSpecs'
import { orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { facilityFieldState } from '@/lib/facilityField'
import { FormFacility } from '@/components/molecules/form-modal'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { matchesIdFormat } from '@/components/shared/importCommon'
import type { Condicion, Herramienta } from '@/features/herramientas/types'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { useHerramientas } from '@/hooks/useHerramientas'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { KpiCard, KpiDistribution, KpiEmpty, KpiRowList } from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { SearchField } from '@/components/molecules/search-field'
import { NumberInput } from '@/components/ui/number-input'
import { Label } from '@/components/ui/label'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { CustomSelect, DatePickerInput } from '@/components/shared/form-fields'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { cn } from '@/lib/utils'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ActionsCell,
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  IdCell,
  NameCell,
  RowAction,
  TD,
} from '@/components/shared/DataTable'
import { col, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { TypeIconChip } from '@/components/ui/type-icon-chip'
import { Wrench } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useModalHistory } from '@/hooks/useModalHistory'

// ── Types ──────────────────────────────────────────────────────────────────

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Herramienta }
  | { kind: 'delete'; row: Herramienta }
  | { kind: 'import' }

// ── Constants ──────────────────────────────────────────────────────────────
/** The tool chip next to the name; tools have no type, so one neutral tone. */
const TOOL_TONE = 'bg-muted text-muted-foreground'
const TODAY = new Date().toISOString().split('T')[0]
const CONDICIONES: Condicion[] = ['Bueno', 'Regular', 'En mantenimiento', 'Fuera de servicio']

// ── Helpers ────────────────────────────────────────────────────────────────
function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Same columns as the import template, so an exported file imports back. */
function toCSV(rows: Herramienta[], facilityName: (id?: string | null) => string) {
  const head = TOOL_IMPORT_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.nombre,
        r.condicion,
        r.ultimoMantenimiento,
        commaDecimal(r.purchase_cost),
        commaDecimal(r.maintenance_cost),
        facilityName(r.facility),
        r.notas,
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── CondicionBadge ─────────────────────────────────────────────────────────
const CONDICION_META: Record<
  Condicion,
  { badge: 'success' | 'warning' | 'info' | 'error'; icon: string; bar: string; chip: string }
> = {
  Bueno: {
    badge: 'success',
    icon: 'circle-check',
    bar: 'bg-success',
    chip: 'bg-success-100 text-success-foreground',
  },
  Regular: {
    badge: 'warning',
    icon: 'triangle-alert',
    bar: 'bg-warning-dot',
    chip: 'bg-warning-100 text-warning-foreground',
  },
  'En mantenimiento': {
    badge: 'info',
    icon: 'settings',
    bar: 'bg-info',
    chip: 'bg-info-100 text-info-foreground',
  },
  'Fuera de servicio': {
    badge: 'error',
    icon: 'ban',
    bar: 'bg-destructive',
    chip: 'bg-destructive-100 text-destructive-900',
  },
}

function CondicionBadge({ value }: { value: Condicion }) {
  return <Badge tone={CONDICION_META[value].badge}>{value}</Badge>
}

// Design flags a tool as overdue after six months without maintenance.
const STALE_DAYS = 180

function daysSince(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  return Math.floor((Date.now() - new Date(y, m - 1, d).getTime()) / 86_400_000)
}

function MaintenanceDate({ iso, inline }: { iso: string; inline?: boolean }) {
  const days = iso ? daysSince(iso) : null
  const stale = days !== null && days > STALE_DAYS
  return (
    <span className={cn('flex gap-x-2', inline ? 'items-center' : 'flex-col')}>
      <span className="text-sm tabular-nums">{fmtDate(iso)}</span>
      {days !== null && days >= 0 && (
        <span
          className={cn(
            'text-2xs font-semibold',
            stale ? 'text-warning-foreground' : 'text-muted-foreground',
          )}
        >
          hace {days} {days === 1 ? 'día' : 'días'}
        </span>
      )}
    </span>
  )
}

// Mobile: inputs are 48px high with a 12px radius.
const MOBILE_FIELD = 'max-md:h-12 max-md:rounded-xl max-md:text-base'

// ── HerramientaForm ────────────────────────────────────────────────────────
type HerramientaDraft = {
  id: string
  nombre: string
  condicion: Condicion
  ultimoMantenimiento: string
  facility: string
  notas: string
  purchase_cost: string
  maintenance_cost: string
}

function HerramientaForm({
  title,
  sub,
  initial,
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Herramienta
  onCancel: () => void
  onSave: (h: Herramienta) => void
}) {
  const { facilities } = useActiveFacility()
  const facilityState = facilityFieldState(facilities, initial?.facility, !!initial)
  const [d, setD] = useState<HerramientaDraft>(() =>
    initial
      ? {
          ...initial,
          facility: initial.facility ?? facilityState.defaultId,
          purchase_cost: String(initial.purchase_cost ?? ''),
          maintenance_cost: String(initial.maintenance_cost ?? ''),
        }
      : {
          id: '',
          nombre: '',
          condicion: 'Bueno',
          ultimoMantenimiento: '',
          facility: facilityState.defaultId,
          notas: '',
          purchase_cost: '',
          maintenance_cost: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof HerramientaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))
  // An old tool keeps a code from before the rule until its ID is edited.
  const idChanged = !initial || d.id !== initial.id
  const idError =
    d.id.trim() && idChanged && !matchesIdFormat(d.id.trim(), 'HER')
      ? 'Usa el formato HER-NNN (ej: HER-016)'
      : null
  const valid =
    d.id.trim() &&
    !idError &&
    d.nombre.trim() &&
    d.ultimoMantenimiento &&
    d.purchase_cost !== '' &&
    d.maintenance_cost !== ''
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  return (
    <ModalFrame
      icon={<Icon name="wrench" size={18} />}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      className="md:max-w-[600px]"
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid || (!!initial && !isDirty)}
            onClick={() =>
              valid &&
              onSave({
                ...d,
                _uuid: initial?._uuid ?? '',
                facility: d.facility || undefined,
                purchase_cost: d.purchase_cost === '' ? null : Number(d.purchase_cost),
                maintenance_cost: d.maintenance_cost === '' ? null : Number(d.maintenance_cost),
              })
            }
          />
        </>
      }
    >
      <FormGrid>
        {orderFormFields<ToolFieldKey>(TOOL_FIELD_ORDER, {
          id: (
            <InputGroup label="ID" required error={idError}>
              <Input
                className={cn('font-mono', MOBILE_FIELD)}
                placeholder="HER-016"
                value={d.id}
                onChange={(e) => set('id', e.target.value.toUpperCase())}
              />
            </InputGroup>
          ),
          nombre: (
            <InputGroup label="Nombre" required>
              <Input
                className={MOBILE_FIELD}
                placeholder="Ej. Tractor John Deere"
                value={d.nombre}
                onChange={(e) => set('nombre', e.target.value)}
              />
            </InputGroup>
          ),
          condicion: (
            <InputGroup label="Condición" required>
              <CustomSelect
                value={d.condicion}
                options={[...CONDICIONES]}
                onChange={(v) => set('condicion', v as Condicion)}
              />
            </InputGroup>
          ),
          ultimoMantenimiento: (
            <InputGroup label="Último mantenimiento" required>
              <DatePickerInput
                value={d.ultimoMantenimiento}
                onChange={(v) => set('ultimoMantenimiento', v)}
                max={TODAY}
              />
            </InputGroup>
          ),
          purchase_cost: (
            <InputGroup label="Costo de adquisición (COP)" required>
              <NumberInput
                className={MOBILE_FIELD}
                prefix="$"
                placeholder="Ej. 800000 o 800000,50"
                value={d.purchase_cost}
                onValueChange={(nv) => set('purchase_cost', nv)}
              />
            </InputGroup>
          ),
          maintenance_cost: (
            <InputGroup label="Costo último mant. (COP)" required>
              <NumberInput
                className={MOBILE_FIELD}
                prefix="$"
                placeholder="Ej. 50000 o 50000,50"
                value={d.maintenance_cost}
                onValueChange={(nv) => set('maintenance_cost', nv)}
              />
            </InputGroup>
          ),
          sede: (
            <FormFacility
              id="tool-sede"
              facilities={facilities}
              state={facilityState}
              hadFacility={!!initial?.facility}
              value={d.facility}
              onChange={(v) => set('facility', v)}
            />
          ),
          notas: (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tool-notas" optional size="md" className="mb-0">
                Notas
              </Label>
              <textarea
                id="tool-notas"
                className={cn(
                  'min-h-[76px] w-full resize-none rounded-lg border border-border bg-white px-3 py-2.5 text-md text-foreground',
                  'placeholder:text-placeholder max-md:rounded-xl max-md:text-base',
                  'transition-[border-color,box-shadow] duration-[120ms]',
                  'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
                )}
                rows={2}
                placeholder="Observaciones opcionales…"
                value={d.notas}
                onChange={(e) => set('notas', e.target.value)}
              />
            </div>
          ),
        })}
      </FormGrid>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted-foreground">
        <span className="font-medium text-accent">*</span> Los campos marcados con asterisco son
        obligatorios.
      </p>
    </ModalFrame>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-')

// ── HerramientasContent ────────────────────────────────────────────────────
function HerramientasContent() {
  const { facilities, facilityId } = useActiveFacility()
  const stampFacility = useStampImportFacility()
  const { canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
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
  const hasActions = canWrite || canDelete
  const {
    herramientas: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
  } = useHerramientas()
  const [query, setQuery] = useInitialSearch()
  const [costoMin, setCostoMin] = useState('')
  const [costoMax, setCostoMax] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [modal, setModalRaw, finishModal] = useModalHistory<ModalState>()
  const showToast = useToast()
  // Every code on the device, other facilities included: the list on screen is scoped.
  const takenCodes = useTakenCodes('tools')
  const importRows = useCsvImport<Herramienta>({
    module: 'herramientas',
    noun: { one: 'herramienta importada', many: 'herramientas importadas' },
    run: (rows) => importHerramientas(stampFacility(rows), facilityId),
    close: finishModal,
    refresh: refetch,
  })

  const lockOf = useFacilityLock()
  const rowLock = (r: Herramienta) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  useEffect(() => {
    setPage(1)
  }, [query, costoMin, costoMax])

  const clearAll = () => {
    table.reset()
    setQuery('')
    setCostoMin('')
    setCostoMax('')
  }

  const searched = useMemo(() => {
    let rows = [...data]
    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [r.id, r.nombre, r.condicion, fmtDate(r.ultimoMantenimiento), r.notas].some((v) =>
          v.toLowerCase().includes(q),
        ),
      )
    if (costoMin !== '') rows = rows.filter((r) => (r.purchase_cost ?? 0) >= Number(costoMin))
    if (costoMax !== '') rows = rows.filter((r) => (r.purchase_cost ?? 0) <= Number(costoMax))
    return rows
  }, [data, query, costoMin, costoMax])

  const columns = useMemo(
    () =>
      orderByFieldKeys(
        [
          col<Herramienta>({ key: 'id', label: 'ID', filter: 'text', value: (r) => r.id }),
          col<Herramienta>({
            key: 'nombre',
            label: 'Herramienta',
            filter: 'text',
            value: (r) => r.nombre,
          }),
          col<Herramienta>({
            key: 'condicion',
            label: 'Condición',
            filter: 'list',
            options: CONDICIONES,
            value: (r) => r.condicion,
          }),
          col<Herramienta>({
            key: 'ultimoMantenimiento',
            label: 'Último mant.',
            filter: 'date',
            maxDate: TODAY,
            value: (r) => r.ultimoMantenimiento,
          }),
          col<Herramienta>({
            key: 'purchase_cost',
            label: 'Costo compra',
            filter: 'number',
            format: 'money',
            value: (r) => r.purchase_cost ?? null,
          }),
          col<Herramienta>({
            key: 'maintenance_cost',
            label: 'Costo mant.',
            filter: 'number',
            format: 'money',
            value: (r) => r.maintenance_cost ?? null,
          }),
          col<Herramienta>({
            key: 'sede',
            label: 'Sede',
            filter: 'list',
            value: (r) =>
              r.facility ? (facilities.find((f) => f.id === r.facility)?.name ?? '') : '',
          }),
          plainCol<Herramienta>('notas', 'Notas'),
          plainCol<Herramienta>('acciones', 'Acciones', 'right'),
        ],
        TOOL_FIELD_ORDER,
        (c) => c.key,
      ),
    [facilities],
  )
  const table = useTableControls(searched, columns, {}, { key: 'nombre', dir: 'asc' })
  const { sortKey, sortDir, rows: filtered } = table

  useEffect(() => {
    setPage(1)
  }, [table.filters, sortKey, sortDir])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)

  // Mobile sort chips cycle asc, desc, then back to the default order by name.

  const hasFilter = !!(query || costoMin !== '' || costoMax !== '' || table.isDirty)

  if (loading) return <PageSkeleton label="Cargando herramientas…" />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const countOf = (c: Condicion) => data.filter((r) => r.condicion === c).length

  const newTool = () => guard(() => setModal({ kind: 'new' }))

  const staleTools = filtered.filter(
    (r) => r.ultimoMantenimiento && (daysSince(r.ultimoMantenimiento) ?? 0) > STALE_DAYS,
  )
  const totalValue = filtered.reduce((sum, r) => sum + (r.purchase_cost ?? 0), 0)
  const totalMaintenance = filtered.reduce((sum, r) => sum + (r.maintenance_cost ?? 0), 0)
  const outOfUse = countOf('En mantenimiento') + countOf('Fuera de servicio')
  const sumCost = (rows: Herramienta[], c: Condicion) =>
    rows.filter((r) => r.condicion === c).reduce((sum, r) => sum + (r.purchase_cost ?? 0), 0)
  const valueOf = (c: Condicion) => sumCost(data, c)
  const filteredValueOf = (c: Condicion) => sumCost(filtered, c)
  const facilityName = (id?: string | null) =>
    id ? (facilities.find((f) => f.id === id)?.name ?? null) : null

  const onExportClick = async () => {
    if (isBlocked) {
      setBlockModal(true)
      return
    }
    if (isReadOnly) {
      setPastDueModal(true)
      return
    }
    if (!canExport) {
      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
      return
    }
    const doExport = async () => {
      setExportBusy(true)
      try {
        triggerDownload(
          `herramientas_${new Date().toISOString().slice(0, 10)}.csv`,
          toCSV(filtered, (id) => facilityName(id) ?? ''),
        )
        showToast(
          `${filtered.length} ${filtered.length === 1 ? 'herramienta exportada' : 'herramientas exportadas'} a CSV`,
        )
        logCsvActivity('exportacion', 'herramientas', filtered.length)
      } finally {
        setExportBusy(false)
      }
    }
    // Same request/check/consume flow for every role, admin
    // included: an admin auto-approving their own request
    // skipped the backend's actual approval gate (audit 2.13
    // follow-up).
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('herramientas')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    await doExport()
    if (id) consumeExportApproval(id)
  }

  const emptyState = (
    <EmptyState
      icon="wrench"
      title="Sin herramientas registradas"
      description={
        hasFilter
          ? 'No hay herramientas que coincidan con los filtros actuales.'
          : 'Agrega tu primera herramienta o impórtalas desde una plantilla.'
      }
      filtered={hasFilter}
    />
  )

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6 lg:p-8">
      <PageHeader
        title="Herramientas y equipos"
        subtitle="El equipo agrícola de tu finca con su condición, sede y costo de compra. Registra cada mantenimiento con su fecha y costo para saber en qué estado está cada herramienta."
        actions={
          <ModuleActions
            onClearFilters={clearAll}
            hasActiveFilter={hasFilter}
            onImport={
              canImport && canImportCsv
                ? () => guard(() => setModal({ kind: 'import' }))
                : undefined
            }
            onExport={canExportCsv ? onExportClick : undefined}
            exportDisabled={filtered.length === 0 || exportBusy}
            createLabel="Agregar herramienta"
            createIcon="wrench"
            onCreate={canWrite ? newTool : undefined}
          />
        }
      />

      <SummaryCards
        columns={3}
        tiles={[
          { value: data.length, label: 'Herramientas' },
          { value: outOfUse, label: 'Sin uso', tone: 'error' },
          { value: staleTools.length, label: 'Sin mant.', tone: 'accent' },
        ]}
      >
        {(open) => (
          <>
            <KpiCard
              label="Herramientas"
              icon={<Icon name="wrench" size={20} />}
              value={data.length}
              sub={`${countOf('Bueno')} en buen estado · ${outOfUse} sin poder usarse`}
            >
              <KpiDistribution
                label="Distribución por condición"
                open={open}
                empty={<KpiEmpty>No hay herramientas registradas</KpiEmpty>}
                note="Condición actual de cada herramienta de la sede. No sigue los filtros de la lista."
                items={CONDICIONES.map((c) => ({
                  key: c,
                  label: c,
                  count: countOf(c),
                  barClass: CONDICION_META[c].bar,
                  chipClass: CONDICION_META[c].chip,
                  icon: <Icon name={CONDICION_META[c].icon} size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={c}
                      rows={[
                        { label: 'Herramientas', value: String(countOf(c)) },
                        { label: 'Costo de compra', value: fmtCOP(valueOf(c)) },
                      ]}
                    />
                  ),
                }))}
              />
            </KpiCard>

            <KpiCard
              label="Valor del equipo"
              icon={<Icon name="banknote" size={20} />}
              value={fmtCOP(totalValue)}
              sub={`costo de compra · ${fmtCOP(totalMaintenance)} en mantenimiento`}
            >
              <KpiDistribution
                label="Valor por condición"
                open={open}
                empty={<KpiEmpty>Sin costos de compra registrados</KpiEmpty>}
                note="Suma el costo de compra de las herramientas que muestra la lista, con sus filtros."
                items={CONDICIONES.map((c) => ({
                  key: c,
                  label: c,
                  count: fmtCOP(filteredValueOf(c)),
                  value: filteredValueOf(c),
                  barClass: CONDICION_META[c].bar,
                  chipClass: CONDICION_META[c].chip,
                  icon: <Icon name={CONDICION_META[c].icon} size={15} />,
                }))}
              />
            </KpiCard>

            <KpiCard
              label="Mantenimiento vencido"
              icon={<Icon name="clock" size={20} />}
              status={{ kind: 'warn', count: staleTools.length }}
              value={staleTools.length}
              sub="más de 6 meses sin mantenimiento"
            >
              <KpiRowList
                open={open}
                empty={<KpiEmpty>Todas las herramientas tienen el mantenimiento al día</KpiEmpty>}
                note="Cuenta desde el último mantenimiento registrado, de las herramientas que muestra la lista, con sus filtros."
                rows={staleTools.map((r) => ({
                  key: r._uuid,
                  label: r.nombre,
                  detail: fmtDate(r.ultimoMantenimiento),
                }))}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>

      {/* Condition and sorting (mobile) */}
      <div className="lg:hidden">
        <MobileListFilters
          columns={columns}
          controls={table}
          filters={['condicion']}
          sorts={['nombre', 'ultimoMantenimiento']}
        />
      </div>

      <ListPanel
        toolbar={
          <ListPanelHeader>
            <p className="text-sm text-muted-foreground max-lg:hidden">
              Valor total del equipo{' '}
              <strong className="font-semibold text-foreground">{fmtCOP(totalValue)}</strong> ·
              costo de mantenimiento{' '}
              <strong className="font-semibold text-foreground">{fmtCOP(totalMaintenance)}</strong>
            </p>
            <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
              <SearchField
                variant="toolbar"
                placeholder="Buscar herramienta, condición o notas…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <FilterButton
                label="Costo adq."
                kind="number"
                numberFormat="money"
                value={{ min: costoMin, max: costoMax }}
                onChange={(v) => {
                  const r = (v as RangeFilter | null) ?? { min: '', max: '' }
                  setCostoMin(r.min)
                  setCostoMax(r.max)
                  setPage(1)
                }}
              />
            </div>
          </ListPanelHeader>
        }
        footer={
          filtered.length > 0 && (
            <Pagination
              total={filtered.length}
              pageSize={pageSize}
              page={page}
              onPage={setPage}
              onPageSize={(s) => {
                setPageSize(s)
                setPage(1)
              }}
            />
          )
        }
      >
        {filtered.length === 0 && emptyState}

        {/* Mobile card list */}
        {filtered.length > 0 && (
          <div className="space-y-3 lg:hidden">
            {paginated.map((r) => (
              <div
                key={r._uuid}
                {...lockedRowProps(rowLock(r))}
                className={cn(
                  'rounded-[14px] border border-border bg-white p-4',
                  r.condicion === 'Fuera de servicio' &&
                    'border-destructive-300 bg-destructive-100/30',
                  rowLock(r) && LOCKED_ROW_CLASS,
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-[42px] shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <Icon name="wrench" size={18} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="inline-flex items-center gap-0 text-md font-semibold leading-snug text-foreground">
                      {r.nombre}
                      <DirtyIndicator isDirty={r._dirty} />
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {[r.id, facilityName(r.facility)].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <CondicionBadge value={r.condicion} />
                      <MaintenanceDate iso={r.ultimoMantenimiento} inline />
                    </div>
                  </div>
                </div>
                {hasActions && (
                  <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                    {canWrite && (
                      <Button
                        variant="outline"
                        iconLeft={<Icon name="pencil" size={14} />}
                        className="flex-1"
                        onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      >
                        Editar
                      </Button>
                    )}
                    {canDelete && (
                      <DeleteButton
                        className="flex-1"
                        onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Table: hidden on mobile */}
        <DataTable className="hidden lg:block" isEmpty={filtered.length === 0} emptyState={null}>
          <DataHead>
            <ColumnHeads columns={columns} controls={table} skip={hasActions ? [] : ['acciones']} />
          </DataHead>
          <tbody>
            {paginated.map((r) => (
              <DataRow
                key={r._uuid}
                lock={rowLock(r)}
                className={cn(
                  r.condicion === 'Fuera de servicio' &&
                    'bg-destructive-100/30 hover:bg-destructive-100/60',
                )}
              >
                <IdCell>{r.id}</IdCell>
                <NameCell
                  icon={<TypeIconChip glyph={Wrench} tone={TOOL_TONE} label="Herramienta" />}
                  name={r.nombre}
                  dirty={r._dirty}
                />
                <td className={TD}>
                  <CondicionBadge value={r.condicion} />
                </td>
                <td className={cn(TD, 'whitespace-nowrap')}>
                  <MaintenanceDate iso={r.ultimoMantenimiento} />
                </td>
                <td className={cn(TD, 'whitespace-nowrap text-right font-medium tabular-nums')}>
                  {fmtCOP(r.purchase_cost)}
                </td>
                <td
                  className={cn(
                    TD,
                    'whitespace-nowrap text-right tabular-nums text-muted-foreground',
                  )}
                >
                  {fmtCOP(r.maintenance_cost)}
                </td>
                <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>
                  {facilityName(r.facility) ?? '-'}
                </td>
                <td className={cn(TD, 'max-w-[320px]')}>
                  <ExpandableNote note={r.notas || null} />
                </td>
                {hasActions && (
                  <ActionsCell>
                    {canWrite && (
                      <RowAction
                        icon="pencil"
                        label={`Editar ${r.nombre}`}
                        title="Editar"
                        onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                      />
                    )}
                    {canDelete && (
                      <RowAction
                        icon="trash-2"
                        label={`Eliminar ${r.nombre}`}
                        title="Eliminar"
                        danger
                        onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                      />
                    )}
                  </ActionsCell>
                )}
              </DataRow>
            ))}
          </tbody>
        </DataTable>
      </ListPanel>

      {/* Modals */}
      {modal?.kind === 'import' && (
        <HerramientasImportModal
          existingIds={takenCodes}
          facilities={facilities}
          onCancel={() => setModal(null)}
          onImport={importRows}
        />
      )}
      {modal?.kind === 'new' && (
        <HerramientaForm
          title="Nueva herramienta"
          sub="Completa los datos de la herramienta a registrar."
          onCancel={() => setModal(null)}
          onSave={async (h) => {
            try {
              await create(h)
              finishModal()
              showToast(`Herramienta ${h.nombre} agregada`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}
      {modal?.kind === 'edit' && (
        <HerramientaForm
          title={`Editar ${modal.row.nombre}`}
          sub="Modifica los campos y guarda los cambios."
          initial={modal.row}
          onCancel={() => setModal(null)}
          onSave={async (h) => {
            try {
              await update(h)
              finishModal()
              showToast(`Herramienta ${h.nombre} actualizada`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteConfirmModal
          title="Eliminar herramienta"
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{modal.row.nombre}</strong> ({modal.row.id}) del
              registro?
            </>
          }
          guidance="Úsala solo si la cargaste por error: también quita su valor y su mantenimiento del estado de resultados. Si la herramienta se dañó o ya no la usas, cambia su condición a «Fuera de servicio» en «Editar»."
          onCancel={() => setModal(null)}
          onConfirm={async () => {
            try {
              await remove(modal.row._uuid)
              finishModal()
              showToast(`Herramienta ${modal.row.nombre} eliminada`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="herramientas"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────
export function HerramientasPage() {
  return (
    <AppLayout activeNav="herramientas">
      <HerramientasContent />
    </AppLayout>
  )
}
