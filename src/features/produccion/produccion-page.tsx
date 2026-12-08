import React, { useState, useMemo, useRef, useEffect } from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { HistoryNotice } from '@/components/shared/HistoryNotice'
import { SearchField } from '@/components/molecules/search-field'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { EmptyState } from '@/components/molecules/empty-state'
import { DeleteConfirmCard } from '@/components/molecules/delete-confirm-modal'
import {
  ActionsCell,
  CreatedAtCell,
  ColumnCells,
  ColumnHeads,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  IdCell,
  MoneyCell,
  NameCell,
  NoteCell,
  QtyCell,
  RowActions,
  type RowActionItem,
  SelectAllTh,
  SelectCell,
  TD,
} from '@/components/shared/DataTable'
import { col, notesCol, plainCol, useTableControls } from '@/components/shared/useTableControls'
import { PageSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { ProduccionImportModal } from '@/features/produccion/produccionImport'
import { PeriodBar } from '@/components/shared/PeriodBar'
import { PRODUCTION_PERIODS, productionPeriodFromParam } from '@/components/shared/periods'
import { QTY_DECIMALS } from '@/lib/quantity'
import { TextAction } from '@/components/ui/text-action'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import type { BatchStatus, LoteProd, SupplyItem, CategoryGroup } from '@/features/produccion/types'
import {
  BATCH_STATUSES,
  BATCH_STATUS_LABEL,
  CATEGORY_GROUPS,
  CATEGORY_GROUP_LABEL,
  isInCategoryGroup,
} from '@/features/produccion/types'
import { Pagination } from '@/components/shared/Pagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importLotes, productTypeFromLabel } from '@/features/produccion/produccionService'
import { productionTypeItem } from '@/components/molecules/type-items'
import type { ColFilterVal } from '@/components/shared/SortableTh'
import { productionTypeColor } from '@/components/ui/production-icons'
import { ChartTooltip } from '@/components/molecules/chart-tooltip'
import { SectionCard } from '@/components/molecules/section-card'
import { SeriesChart, type SeriesChartPoint } from '@/components/molecules/series-chart'
import { DonutChart } from '@/components/molecules/donut-chart'
import { ChartChipGroup, ChartFilterBar } from '@/components/molecules/chart-filter-bar'
import { BarChartPlaceholder, DonutPlaceholder } from '@/components/molecules/chart-placeholders'
import { Badge } from '@/components/ui/badge'
import {
  MonthComparisonTable,
  type MonthComparisonRow,
} from '@/features/produccion/MonthComparisonTable'
import { formatSupplies, type ProdFieldKey, rowsToCSV } from '@/features/produccion/produccionCsv'
import { orderByFieldKeys } from '@/lib/fieldOrder'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ExportConfirmModal } from '@/components/ExportConfirmModal'
import { useProduccion } from '@/hooks/useProduccion'
import {
  createErrorMessage,
  createdBatchMessage,
  updateErrorMessage,
} from '@/features/produccion/produccionStock'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'
import { cropDisplayName } from '@/features/cultivos/types'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useRole } from '@/hooks/useRole'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { AppLayout } from '@/components/layout/AppLayout'
import { BatchDetailModal } from '@/features/produccion/BatchDetailModal'
import { BatchForm } from '@/features/produccion/BatchForm'
import { BRANCH_LABEL } from '@/features/produccion/catalog'
import { batchBranch, batchProductionCost } from '@/features/produccion/batchFields'
import { commaDecimal } from '@/components/shared/importCommon'
import { fmtCOP } from '@/features/produccion/numbers'
import { useSales } from '@/hooks/useMoneyRecords'
import { availableToSell } from '@/features/finance/moneyService'
import {
  EXIT_REASON_LABEL,
  batchMovementsDelta,
  useBatchMovements,
} from '@/hooks/useBatchMovements'
import {
  BatchAdjustModal,
  BatchExitModal,
  BatchVoidModal,
} from '@/features/produccion/BatchStockModals'
import type { StockLine } from '@/features/produccion/BatchDetailModal'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { Button } from '@/components/ui/button'
import { DeleteButton } from '@/components/ui/action-buttons'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { ProductionTypeIcon } from '@/components/ui/production-type-icon'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import {
  KpiCard,
  KpiDistribution,
  KpiEmpty,
  type KpiDistributionItem,
} from '@/components/molecules/kpi-card'
import { SummaryCards } from '@/components/molecules/summary-cards'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { ApiError } from '@/lib/apiError'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { productOptionsFor, useAnimalTypes } from '@/features/produccion/productOptions'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useTabActions } from '@/hooks/useTabActions'
import { useInitialSearch } from '@/hooks/useInitialSearch'
import {
  batchState,
  buildBatchHistory,
  type BatchHistoryKind,
  type BatchHistoryRow,
} from '@/features/produccion/batchHistory'
import { useModalHistory } from '@/hooks/useModalHistory'

function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

// ── Types ──────────────────────────────────────────────────────────────────────
/** "1.240 L · 30 kg": quantities of different units are never added together. */
function qtyByUnit(rows: { cantidad: number; unidad: string }[]): string {
  const m = new Map<string, number>()
  for (const r of rows) m.set(r.unidad, (m.get(r.unidad) ?? 0) + r.cantidad)
  return [...m].map(([u, q]) => `${fmtQty(q)} ${u}`).join(' · ')
}

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: LoteProd }
  | { kind: 'delete'; row: LoteProd }
  | { kind: 'import' }
  | { kind: 'bulk-delete' }
  | { kind: 'exit'; row: LoteProd }
  | { kind: 'adjust'; row: LoteProd }
  | { kind: 'void'; row: LoteProd }

// ── Constants ──────────────────────────────────────────────────────────────────
// Colombia's day, not the browser's: it caps the batch date the backend
// rejects as future against America/Bogota.
const TODAY = todayInBogota()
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
/** "2026-11" -> "noviembre". */
const monthName = (ym: string) => MONTH_NAMES_ES[Number(ym.slice(5, 7)) - 1]?.toLowerCase() ?? ym
// ── Helpers ────────────────────────────────────────────────────────────────────
function startOfWeekISO(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  return d.toISOString().slice(0, 10)
}

function startOfMonthISO(iso: string) {
  return iso.slice(0, 7) + '-01'
}

function fmtMonthShort(iso: string) {
  const m = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
  const d = new Date(iso + 'T00:00:00')
  return m[d.getMonth()] + ' ' + String(d.getFullYear()).slice(2)
}

function fmtWeekShort(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  return d.getDate() + '/' + String(d.getMonth() + 1).padStart(2, '0')
}

function buildBuckets(fromISO: string, toISO: string, granularity: 'week' | 'month') {
  const buckets: { key: string; label: string }[] = []
  if (!fromISO || !toISO) return buckets
  const seen = new Set<string>()
  const f = new Date(fromISO + 'T00:00:00')
  const t = new Date(toISO + 'T00:00:00')
  const cur = new Date(f)
  while (cur <= t) {
    const iso = cur.toISOString().slice(0, 10)
    const key = granularity === 'week' ? startOfWeekISO(iso) : startOfMonthISO(iso)
    const label = granularity === 'week' ? fmtWeekShort(key) : fmtMonthShort(key)
    if (!seen.has(key)) {
      seen.add(key)
      buckets.push({ key, label })
    }
    cur.setDate(cur.getDate() + 1)
  }
  return buckets
}

function fmtFecha(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return '-'
  return `${d}/${m}/${y}`
}

function fmtQty(v: number) {
  if (!isFinite(v)) return '0'
  return v >= 1000
    ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k'
    : Math.round(v).toLocaleString('es-CO')
}

function downloadFile(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── ExpandableSupplies ─────────────────────────────────────────────────────────
function ExpandableSupplies({ supplies }: { supplies: SupplyItem[] }) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (expanded) return
    const id = requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      setOverflows(el.scrollHeight > el.clientHeight + 2)
    })
    return () => cancelAnimationFrame(id)
  }, [supplies, expanded])

  if (!supplies || supplies.length === 0)
    return <span className="text-xs text-muted-foreground">-</span>

  return (
    <div>
      <div
        ref={ref}
        className={cn(
          'overflow-hidden transition-[max-height] duration-300 ease-in-out',
          expanded ? 'max-h-[600px]' : 'max-h-[3em]',
        )}
      >
        {supplies.map((s, i) => (
          <span key={i} className="text-xs text-muted-foreground">
            {i > 0 && ', '}
            {s.name}{' '}
            <span className="text-primary font-semibold italic">
              ({s.quantity} {s.unit})
            </span>
          </span>
        ))}
      </div>
      {(overflows || expanded) && (
        <TextAction
          onClick={() => setExpanded((e) => !e)}
          icon={<Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={12} />}
          className="mt-0.5 text-xs"
        >
          {expanded ? 'Ver menos' : 'Ver más'}
        </TextAction>
      )}
    </div>
  )
}

const HISTORY_KIND_LABEL: Record<BatchHistoryKind, string> = {
  entrada: 'Entrada',
  salida: 'Salida',
  ajuste: 'Ajuste',
}
const BLOCKED_TIP = 'Compra un plan para continuar'
const HISTORY_KINDS = Object.keys(HISTORY_KIND_LABEL) as BatchHistoryKind[]
const CLOSED_STATUSES: readonly BatchStatus[] = ['agotado', 'anulado']

/** The options a `list` column filter holds, and the same list with `v` toggled. */
const listOf = (f: ColFilterVal | undefined): string[] => (Array.isArray(f) ? f : [])
const toggleIn = (f: ColFilterVal | undefined, v: string): string[] =>
  listOf(f).includes(v) ? listOf(f).filter((x) => x !== v) : [...listOf(f), v]

const STATUS_TONE: Record<BatchStatus, 'success' | 'neutral' | 'error'> = {
  disponible: 'success',
  agotado: 'neutral',
  anulado: 'error',
}

type ProdTableColKey = ProdFieldKey
type StockView = 'open' | 'closed'

// Columns each Estado view leaves out: a batch in Disponibles is never voided,
// and nothing is left of an exhausted or voided one.
const SKIPPED_COLS: Record<StockView, readonly ProdTableColKey[]> = {
  open: ['estado', 'voidedAt', 'voidReason'],
  closed: ['disponible'],
}

// The table has its own order per view; the CSV keeps `PROD_FIELD_ORDER`.
const OPEN_TABLE_ORDER: readonly ProdTableColKey[] = [
  'id',
  'nombre',
  'rama',
  'producto',
  'productoNombre',
  'fecha',
  'cantidad',
  'disponible',
  'area',
  'origen',
  'insumos',
  'horas',
  'costo',
  'costoTotal',
  'costoUnidad',
  'sale_price',
  'responsable',
  'ubicacion',
  'sede',
  'notas',
  'created_at',
  'acciones',
]

const CLOSED_TABLE_ORDER: readonly ProdTableColKey[] = [
  'id',
  'nombre',
  'estado',
  'voidedAt',
  'voidReason',
  'rama',
  'producto',
  'productoNombre',
  'fecha',
  'cantidad',
  'area',
  'origen',
  'insumos',
  'horas',
  'costo',
  'costoTotal',
  'costoUnidad',
  'sale_price',
  'responsable',
  'ubicacion',
  'sede',
  'notas',
  'created_at',
  'acciones',
]

// ── KPI Card components ────────────────────────────────────────────────────────
/** A product of a KPI card as a chip, with the icon and colours of its type. */
const productChip = (
  product: string,
  count: React.ReactNode,
  tooltip?: React.ReactNode,
): KpiDistributionItem =>
  productionTypeItem(productTypeFromLabel(product), product, count, 1, tooltip)

/** The chart colour of a product, the same as its chip. */
const productColor = (product: string) => productionTypeColor(productTypeFromLabel(product))

/** A period figure of a KPI card as a chip. */
function periodChip(
  key: string,
  label: string,
  count: React.ReactNode,
  tooltip?: React.ReactNode,
): KpiDistributionItem {
  return {
    key,
    label,
    count,
    value: 1,
    icon: <Icon name="calendar-days" size={15} />,
    chipClass: 'bg-muted text-foreground',
    tooltip,
  }
}

// ── ProduccionContent ──────────────────────────────────────────────────────────
function ProduccionContent() {
  const { isAdmin, canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv, csvExportLocked } = useModuleAccess()
  const currentUserId = getCurrentUserUuid()
  const { isBlocked, isReadOnly, isExportBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [showExportConfirm, setShowExportConfirm] = useState(false)
  const [exportTarget, setExportTarget] = useState<'activos' | 'historial'>('activos')
  const [exportApprovalId, setExportApprovalId] = useState<string | null>(null)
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
    lotes: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    refetch,
    bulkDelete: bulkDeleteLotesHook,
    voidBatch,
    insumos,
    crops,
  } = useProduccion()
  const { facilities, facilityId: activeFacilityId } = useActiveFacility()
  const onlyFacility = facilities.filter((f) => f.is_active !== false)
  const defaultFacility =
    activeFacilityId ?? (onlyFacility.length === 1 ? onlyFacility[0].id : null)
  const stampFacility = useStampImportFacility()
  const facilityName = (id: string | null | undefined): string | null =>
    id ? (facilities.find((f) => f.id === id)?.name ?? null) : null
  const [teamUsers, setTeamUsers] = useState<Usuario[]>([])
  useEffect(() => {
    getUsuarios()
      .then((users) => setTeamUsers(users))
      .catch(() => {})
  }, [])
  const userNameOf = (uuid: string) => teamUsers.find((u) => u._uuid === uuid)?.nombre ?? null
  const [searchParams] = useSearchParams()
  const [period, setPeriod] = useState('30d')
  const [customFrom, setCustomFrom] = useState('2026-01-01')
  const [customTo, setCustomTo] = useState('2026-04-28')
  useEffect(() => {
    const link = productionPeriodFromParam(searchParams.get('period'), TODAY)
    if (link?.from) setCustomFrom(link.from)
    if (link?.to) setCustomTo(link.to)
    if (link) setPeriod(link.period)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [query, setQuery] = useInitialSearch()
  const [categoryGroup, setCategoryGroup] = useState<'all' | CategoryGroup>('all')
  // Disponibles is the main list; a batch that runs out or is voided moves to
  // Agotados y anulados, and Historial lists the movements of every batch.
  const tabParam = searchParams.get('tab')
  const [showHistory, setShowHistory] = useState(tabParam === 'historial')
  useEffect(() => {
    if (tabParam === 'historial' || tabParam === 'activos') setShowHistory(tabParam === 'historial')
  }, [tabParam])
  // Historial is a log: the header actions belong to the active batches, as in Insumos.
  const tabActions = useTabActions(showHistory ? 'historial' : 'activos', {
    activos: {
      label: 'Agregar lote',
      icon: 'trending-up',
      onCreate: canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined,
    },
  })
  const { sales } = useSales()
  const { movements, create: createMovement, remove: removeMovement } = useBatchMovements()
  const stockLinesOf = (r: LoteProd): StockLine[] =>
    [
      ...sales
        .filter((x) => x.batch === r._uuid)
        .map((x) => ({
          id: x.id,
          date: x.date,
          label: `Venta${x.customer ? ` a ${x.customer}` : ''}`,
          quantity: -x.quantity,
        })),
      ...movements
        .filter((m) => m.batch === r._uuid)
        .map((m) => ({
          id: m.id,
          date: m.date,
          label:
            m.kind === 'ajuste'
              ? `Ajuste: ${m.reasonDetail}`
              : m.reason === 'otro'
                ? m.reasonDetail || 'Otro'
                : EXIT_REASON_LABEL[m.reason],
          quantity: m.kind === 'salida' ? -m.quantity : m.quantity,
          movement: m,
        })),
    ].sort((a, b) => b.date.localeCompare(a.date))
  // Modules link to each other by name: the origin of a batch names its animals.
  const herdNames = useLiveQuery(
    async () =>
      new Map(
        (await db.animals.toArray()).map((a) => [
          a.id,
          String((a as { name?: string }).name ?? ''),
        ]),
      ),
    [],
  )
  const availableOf = (r: LoteProd): number =>
    availableToSell(r.cantidad, sales, r._uuid, undefined, batchMovementsDelta(movements, r._uuid))
  const unitCostOf = (id: string) => insumos.find((x) => x._uuid === id)?.unit_cost ?? null
  const originOf = (r: LoteProd): string => {
    if (r.rama === 'agricola') {
      const c = r.crop ? crops.find((x) => x.id === r.crop) : undefined
      return c ? cropDisplayName(c) : r.crop ? 'Cultivo no visible' : ''
    }
    return (r.animales ?? []).map((id) => herdNames?.get(id) || 'Animal').join(', ')
  }
  const stateOf = (r: LoteProd) => batchState(r, availableOf(r))

  // The stock actions of the batch detail, on the row too, in the same order and
  // with the same weight as its "Más acciones": least to most important.
  const batchRowActions = (r: LoteProd): RowActionItem[] => {
    if (r.estado === 'anulado') return []
    const code = r.id || r.nombre
    const tip = (text: string) => (isBlocked ? BLOCKED_TIP : text)
    return [
      ...(canDelete
        ? [
            {
              key: 'void',
              icon: 'ban',
              label: `Anular lote ${code}`,
              title: tip('Anular lote'),
              menuLabel: 'Anular lote',
              variant: 'tertiary' as const,
              onClick: () => guard(() => setModal({ kind: 'void', row: r })),
            },
          ]
        : []),
      ...(canWrite
        ? [
            {
              key: 'adjust',
              icon: 'arrow-up-down',
              label: `Ajustar stock de ${code}`,
              title: tip('Ajustar stock'),
              menuLabel: 'Ajustar stock',
              variant: 'secondary' as const,
              onClick: () => guard(() => setModal({ kind: 'adjust', row: r })),
            },
          ]
        : []),
      ...(canWrite && availableOf(r) > 0
        ? [
            {
              key: 'exit',
              icon: 'package-minus',
              label: `Registrar salida de ${code}`,
              title: tip('Registrar salida'),
              menuLabel: 'Registrar salida',
              variant: 'primary' as const,
              onClick: () => guard(() => setModal({ kind: 'exit', row: r })),
            },
          ]
        : []),
    ]
  }
  // The list shows the batches with stock; the chip turns it to the closed ones.
  const [stockView, setStockView] = useState<StockView>('open')
  const inView = (r: LoteProd) => (stateOf(r) === 'disponible') === (stockView === 'open')

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [modal, setModalRaw, finishModal] = useModalHistory<ModalState>()
  const [selectedBatch, setSelectedBatch] = useState<LoteProd | null>(null)
  // A batch opened from Historial is a record to read: no edit, delete or stock action.
  const [batchReadOnly, setBatchReadOnly] = useState(false)
  const openBatch = (batch: LoteProd, readOnly = false) => {
    setBatchReadOnly(readOnly)
    setSelectedBatch(batch)
  }
  const batchByUuid = useMemo(() => new Map(data.map((l) => [l._uuid, l])), [data])
  const freshBatch = selectedBatch
    ? (data.find((l) => l._uuid === selectedBatch._uuid) ?? selectedBatch)
    : null
  const showToast = useToast()
  const importRows = useCsvImport<LoteProd>({
    module: 'produccion',
    noun: { one: 'lote importado', many: 'lotes importados' },
    // Rows with no facility of their own are born into the facility on screen.
    run: (rows) => importLotes(stampFacility(rows)),
    close: finishModal,
    refresh: refetch,
    // A livestock batch names its place; an agricultural one takes its crop's, already there.
    places: (rows) =>
      stampFacility(rows)
        .filter((r) => r.rama !== 'agricola')
        .map((r) => ({ facility: r.facility, location: r.ubicacion })),
  })
  const [chartMode, setChartMode] = useState<'stacked' | 'lines'>('stacked')
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')

  const lockOf = useFacilityLock()
  const rowLock = (r: LoteProd) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  const clearAll = () => {
    table.reset()
    historyTable.reset()
    setQuery('')
    setCategoryGroup('all')
  }

  // "Today" = most recent record date
  const todayISO = TODAY

  // Products the tenant's animals and crops yield, plus any already recorded.
  const animalTypes = useAnimalTypes()
  const productosDisponibles = useMemo(
    () =>
      productOptionsFor(
        animalTypes,
        crops.map((c) => c.type),
        data.map((r) => r.producto),
      ),
    [animalTypes, crops, data],
  )

  // Period range
  const range = useMemo(() => {
    const today = new Date(todayISO + 'T00:00:00')
    if (period === 'custom') return { from: customFrom, to: customTo }
    let days = 30
    if (period === '7d') days = 7
    else if (period === '90d') days = 90
    else if (period === 'year') days = 365
    const from = new Date(today)
    from.setDate(from.getDate() - (days - 1))
    return { from: from.toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) }
  }, [period, customFrom, customTo, todayISO])

  React.useEffect(() => {
    setGranularity(period === '7d' || period === '30d' ? 'week' : 'month')
  }, [period])

  const inRange = useMemo(
    () => data.filter((r) => r.fecha >= range.from && r.fecha <= range.to),
    [data, range],
  )

  // Search and product group; the per-column filters and the sort are the table's.
  const searched = useMemo(() => {
    let rows = data.filter(inView)
    // Consolidated stays the default: with no group picked nothing is cut, which
    // is what the list showed before this filter existed.
    if (categoryGroup !== 'all') {
      rows = rows.filter((r) => isInCategoryGroup(r.rama, categoryGroup))
    }
    // `r.responsable` is the user's UUID; the chips, the column filter and
    // this search all work with the name a person types or clicks, so every
    // comparison resolves the UUID to a name first. A responsable with no
    // match (removed user) falls back to the raw UUID, same as the table cell.
    // Reads `teamUsers` directly (not the `userNameOf` closure) so this memo's
    // own dependency list stays exhaustive-deps clean.
    const responsableName = (r: LoteProd) => {
      if (!r.responsable) return ''
      return teamUsers.find((u) => u._uuid === r.responsable)?.nombre ?? r.responsable
    }

    const q = query.trim().toLowerCase()
    if (q)
      rows = rows.filter((r) =>
        [
          r.id,
          r.nombre,
          r.producto,
          r.productoNombre,
          r.ubicacion,
          originOf(r),
          r.unidad,
          formatSupplies(r.suppliesUsed),
          responsableName(r),
          r.notas,
          String(r.cantidad),
          String(r.horas),
          fmtFecha(r.fecha),
        ].some((v) =>
          String(v || '')
            .toLowerCase()
            .includes(q),
        ),
      )

    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, categoryGroup, teamUsers, stockView, sales, movements, crops, herdNames])

  const columns = useMemo(() => {
    const responsableName = (r: LoteProd) =>
      r.responsable
        ? (teamUsers.find((u) => u._uuid === r.responsable)?.nombre ?? r.responsable)
        : ''
    const sedeName = (r: LoteProd) =>
      (r.facility ? facilities.find((f) => f.id === r.facility)?.name : null) ?? ''
    const cost = (r: LoteProd) => batchProductionCost(r, unitCostOf)
    return orderByFieldKeys(
      [
        col<LoteProd>({
          key: 'id',
          label: 'Identificador único',
          filter: 'list',
          value: (r) => r.id,
        }),
        col<LoteProd>({
          key: 'nombre',
          label: 'Nombre del lote',
          filter: 'list',
          value: (r) => r.nombre,
        }),
        col<LoteProd>({
          key: 'rama',
          label: 'Rama productiva',
          filter: 'list',
          search: false,
          options: ['pecuaria', 'agricola'],
          optionLabels: BRANCH_LABEL,
          value: (r) => r.rama,
        }),
        col<LoteProd>({
          key: 'producto',
          label: 'Tipo de producto',
          filter: 'list',
          options: productosDisponibles,
          value: (r) => r.producto,
        }),
        col<LoteProd>({
          key: 'productoNombre',
          label: 'Nombre del producto',
          filter: 'list',
          value: (r) => r.productoNombre,
        }),
        col<LoteProd>({
          key: 'fecha',
          label: 'Fecha de producción',
          filter: 'date',
          maxDate: TODAY,
          sortFirst: 'desc',
          value: (r) => r.fecha,
        }),
        col<LoteProd>({
          key: 'origen',
          label: 'Origen del lote',
          filter: 'list',
          value: originOf,
        }),
        col<LoteProd>({
          key: 'ubicacion',
          label: 'Ubicación',
          filter: 'list',
          value: (r) => r.ubicacion,
        }),
        col<LoteProd>({
          key: 'sede',
          label: 'Sede',
          filter: 'list',
          value: sedeName,
        }),
        col<LoteProd>({
          key: 'cantidad',
          label: 'Cantidad producida',
          filter: 'number',
          rangeDecimals: QTY_DECIMALS,
          sortFirst: 'desc',
          value: (r) => r.cantidad,
        }),
        col<LoteProd>({
          key: 'area',
          label: 'Área producida',
          filter: 'number',
          format: 'area',
          rangeDecimals: 2,
          value: (r) => r.area ?? null,
        }),
        col<LoteProd>({
          key: 'disponible',
          label: 'Cantidad disponible',
          filter: 'number',
          rangeDecimals: QTY_DECIMALS,
          sortFirst: 'desc',
          value: availableOf,
        }),
        col<LoteProd>({
          key: 'estado',
          label: 'Estado de producción',
          filter: 'list',
          options: [...BATCH_STATUSES],
          optionLabels: BATCH_STATUS_LABEL,
          value: stateOf,
        }),
        col<LoteProd>({
          key: 'voidedAt',
          label: 'Fecha de anulación',
          filter: 'date',
          value: (r) => r.voidedAt?.slice(0, 10) ?? '',
        }),
        notesCol<LoteProd>('voidReason', (r) => r.voidReason, 'Motivo de anulación'),
        col<LoteProd>({
          key: 'costo',
          label: 'Costo extra',
          filter: 'number',
          format: 'money',
          value: (r) => r.costo ?? null,
        }),
        col<LoteProd>({
          key: 'costoTotal',
          label: 'Costo total',
          filter: 'number',
          format: 'money',
          value: (r) => cost(r).total,
        }),
        col<LoteProd>({
          key: 'costoUnidad',
          label: 'Costo por unidad',
          filter: 'number',
          format: 'money',
          value: (r) => cost(r).perUnit,
        }),
        col<LoteProd>({
          key: 'sale_price',
          label: 'Precio de venta',
          filter: 'number',
          format: 'money',
          value: (r) => r.sale_price ?? null,
        }),
        col<LoteProd>({
          key: 'responsable',
          label: 'Responsable',
          filter: 'list',
          value: responsableName,
        }),
        col<LoteProd>({
          key: 'insumos',
          label: 'Insumos consumidos',
          filter: 'list',
          value: (r) => formatSupplies(r.suppliesUsed),
        }),
        col<LoteProd>({
          key: 'horas',
          label: 'Horas de trabajo',
          filter: 'number',
          format: 'hours',
          rangeDecimals: 2,
          value: (r) => r.horas,
        }),
        col<LoteProd>({
          key: 'created_at',
          label: 'Fecha de creación',
          filter: 'date',
          value: (r) => r.createdAt ?? '',
        }),
        notesCol<LoteProd>('notas', (r) => r.notas, 'Notas del lote'),
        plainCol<LoteProd>('acciones', 'Acciones', 'right'),
      ],
      stockView === 'closed' ? CLOSED_TABLE_ORDER : OPEN_TABLE_ORDER,
      (c) => c.key,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    productosDisponibles,
    teamUsers,
    facilities,
    sales,
    movements,
    insumos,
    crops,
    herdNames,
    stockView,
  ])
  const table = useTableControls(searched, columns)
  const { filters: colFilters, setFilter: setColFilter, rows: filtered } = table
  const skippedCols = [...(hasActions ? [] : ['acciones']), ...SKIPPED_COLS[stockView]]
  const switchStockView = (v: StockView) => {
    // A filter on a column the view hides would narrow the list invisibly.
    for (const k of SKIPPED_COLS[v]) setColFilter(k, null)
    if (table.sortKey && (SKIPPED_COLS[v] as readonly string[]).includes(table.sortKey)) {
      table.clearSort()
    }
    setStockView(v)
    setPage(1)
  }

  useEffect(() => {
    setPage(1)
  }, [query, colFilters])
  useEffect(() => {
    setSelectedIds(new Set())
  }, [page, query, colFilters, activeFacilityId])

  // Historial: every stock movement of the batches, with its reason, like Movimientos of Insumos.
  const historySearched = useMemo(() => {
    const batches =
      categoryGroup === 'all' ? data : data.filter((r) => isInCategoryGroup(r.rama, categoryGroup))
    const rows = buildBatchHistory(batches, sales, movements)
    const q = query.trim().toLowerCase()
    return q
      ? rows.filter((h) =>
          [h.batchCode, h.producto, h.reason, userNameOf(h.user) ?? '', fmtFecha(h.date)].some(
            (v) => v.toLowerCase().includes(q),
          ),
        )
      : rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, sales, movements, categoryGroup, query, teamUsers])
  const historyColumns = useMemo(
    () => [
      col<BatchHistoryRow>({
        key: 'lote',
        label: 'Lote (nombre e identificador)',
        filter: 'list',
        value: (h) => [h.batchName, h.batchCode].filter(Boolean).join(' '),
        tabs: [
          { key: 'nombre', label: 'Nombre', value: (h) => h.batchName || '' },
          { key: 'id', label: 'ID', value: (h) => h.batchCode || '' },
        ],
      }),
      col<BatchHistoryRow>({
        key: 'movimiento',
        label: 'Tipo de movimiento',
        filter: 'list',
        options: HISTORY_KINDS,
        optionLabels: HISTORY_KIND_LABEL,
        value: (h) => h.kind,
      }),
      col<BatchHistoryRow>({
        key: 'producto',
        label: 'Tipo de producto',
        filter: 'list',
        options: productosDisponibles,
        value: (h) => h.producto,
      }),
      col<BatchHistoryRow>({
        key: 'cantidad',
        label: 'Cantidad movida',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (h) => h.quantity,
      }),
      col<BatchHistoryRow>({
        key: 'anterior',
        label: 'Existencia anterior',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (h) => h.before,
      }),
      col<BatchHistoryRow>({
        key: 'nuevo',
        label: 'Existencia nueva',
        filter: 'number',
        rangeDecimals: QTY_DECIMALS,
        value: (h) => h.after,
      }),
      col<BatchHistoryRow>({
        key: 'fecha',
        label: 'Fecha del movimiento',
        filter: 'date',
        maxDate: TODAY,
        sortFirst: 'desc',
        value: (h) => h.date,
      }),
      col<BatchHistoryRow>({
        key: 'motivo',
        label: 'Motivo del movimiento',
        filter: 'list',
        value: (h) => h.reason,
      }),
      col<BatchHistoryRow>({
        key: 'usuario',
        label: 'Responsable',
        filter: 'list',
        value: (h) => userNameOf(h.user) ?? '',
      }),
      notesCol<BatchHistoryRow>('notas', (h) => h.note, 'Notas del movimiento'),
      plainCol<BatchHistoryRow>('acciones', 'Acciones', 'right'),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [productosDisponibles, teamUsers],
  )
  const historyTable = useTableControls(historySearched, historyColumns)
  const historyRows = historyTable.rows
  const historyPage = historyRows.slice((page - 1) * pageSize, page * pageSize)
  useEffect(() => {
    setPage(1)
  }, [historyTable.filters])

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize)
  const pageIds = paginated.map((r) => r._uuid)
  const allSelectedOnPage = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))
  const toggleSelectPage = () =>
    setSelectedIds((s) => {
      const n = new Set(s)
      if (allSelectedOnPage) pageIds.forEach((id) => n.delete(id))
      else pageIds.forEach((id) => n.add(id))
      return n
    })

  // Chart data
  const productosEnRango = useMemo(() => {
    const s = new Set<string>()
    inRange.forEach((r) => s.add(r.producto))
    const totals: Record<string, number> = {}
    inRange.forEach((r) => {
      totals[r.producto] = (totals[r.producto] || 0) + r.cantidad
    })
    return Array.from(s).sort((a, b) => (totals[b] || 0) - (totals[a] || 0))
  }, [inRange])

  const [hiddenProducts, setHiddenProducts] = useState<string[]>([])
  const chartProducts = productosEnRango.filter((p) => !hiddenProducts.includes(p))
  const barData = useMemo((): SeriesChartPoint[] => {
    const buckets = buildBuckets(range.from, range.to, granularity)
    const byKey: Record<string, SeriesChartPoint> = {}
    buckets.forEach((b) => {
      byKey[b.key] = {
        label: b.label,
        title: granularity === 'week' ? `Semana del ${b.label}` : b.label,
      }
    })
    inRange.forEach((r) => {
      const key = granularity === 'week' ? startOfWeekISO(r.fecha) : startOfMonthISO(r.fecha)
      const point = byKey[key]
      if (!point) return
      point[r.producto] = (Number(point[r.producto]) || 0) + r.cantidad
    })
    return buckets.map((b) => byKey[b.key])
  }, [inRange, range, granularity])

  const donutData = useMemo(() => {
    const m = new Map<string, LoteProd[]>()
    inRange.forEach((r) => m.set(r.producto, [...(m.get(r.producto) ?? []), r]))
    return [...m]
      .map(([label, rows]) => ({
        name: label,
        value: rows.length,
        color: productColor(label),
        detail: qtyByUnit(rows),
      }))
      .sort((a, b) => b.value - a.value)
  }, [inRange])

  // KPIs
  const monthCurrent = todayISO.slice(0, 7)
  const prevMonthDate = useMemo(() => {
    const d = new Date(todayISO + 'T00:00:00')
    d.setDate(1)
    d.setMonth(d.getMonth() - 1)
    return d.toISOString().slice(0, 7)
  }, [todayISO])

  const totalCurrentMonth = useMemo(
    () =>
      data.filter((r) => r.fecha.slice(0, 7) === monthCurrent).reduce((s, r) => s + r.cantidad, 0),
    [data, monthCurrent],
  )

  const totalPrevMonth = useMemo(
    () =>
      data.filter((r) => r.fecha.slice(0, 7) === prevMonthDate).reduce((s, r) => s + r.cantidad, 0),
    [data, prevMonthDate],
  )

  const variationPct =
    totalPrevMonth === 0
      ? totalCurrentMonth > 0
        ? null
        : 0
      : ((totalCurrentMonth - totalPrevMonth) / totalPrevMonth) * 100

  const totalRange = inRange.reduce((s, r) => s + r.cantidad, 0)
  const days = Math.max(
    1,
    Math.round(
      (new Date(range.to + 'T00:00:00').getTime() - new Date(range.from + 'T00:00:00').getTime()) /
        (1000 * 60 * 60 * 24),
    ) + 1,
  )
  const avgDaily = totalRange / days

  const bestDay = useMemo<{ fecha: string; total: number } | null>(() => {
    const m: Record<string, number> = {}
    inRange.forEach((r) => {
      m[r.fecha] = (m[r.fecha] || 0) + r.cantidad
    })
    let best: { fecha: string; total: number } | null = null
    Object.entries(m).forEach(([fecha, total]) => {
      if (!best || total > best.total) best = { fecha, total }
    })
    return best
  }, [inRange])

  const top3Current = useMemo(() => {
    const m: Record<string, number> = {}
    data
      .filter((r) => r.fecha.slice(0, 7) === monthCurrent)
      .forEach((r) => {
        m[r.producto] = (m[r.producto] || 0) + r.cantidad
      })
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
  }, [data, monthCurrent])

  const top3Prev = useMemo(() => {
    const m: Record<string, number> = {}
    data
      .filter((r) => r.fecha.slice(0, 7) === prevMonthDate)
      .forEach((r) => {
        m[r.producto] = (m[r.producto] || 0) + r.cantidad
      })
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
  }, [data, prevMonthDate])
  const productLotsTooltip = (product: string, month: string) => (
    <ChartTooltip
      title={`Lotes de ${product} · ${monthName(month)}`}
      rows={data
        .filter((row) => row.producto === product && row.fecha.slice(0, 7) === month)
        .sort((a, b) => b.cantidad - a.cantidad)
        .slice(0, 5)
        .map((row) => ({
          label: fmtFecha(row.fecha),
          value: `${fmtQty(row.cantidad)} ${row.unidad}`.trim(),
        }))}
    />
  )

  // Mes vs Mes
  const mvmRows = useMemo((): MonthComparisonRow[] => {
    // Keyed by product and unit: litres and kilos of one product are not one figure.
    const cur: Record<string, number> = {},
      prev: Record<string, number> = {}
    const key = (r: LoteProd) => `${r.producto}\u0000${r.unidad}`
    data.forEach((r) => {
      const m = r.fecha.slice(0, 7)
      if (m === monthCurrent) cur[key(r)] = (cur[key(r)] || 0) + r.cantidad
      if (m === prevMonthDate) prev[key(r)] = (prev[key(r)] || 0) + r.cantidad
    })
    const all = new Set([...Object.keys(cur), ...Object.keys(prev)])
    return Array.from(all)
      .map((k) => {
        const [producto, unidad] = k.split('\u0000')
        const actual = cur[k] || 0
        const anterior = prev[k] || 0
        const delta =
          anterior === 0 ? (actual === 0 ? 0 : 100) : ((actual - anterior) / anterior) * 100
        return { producto, unidad, actual, anterior, delta }
      })
      .sort((a, b) => b.actual - a.actual)
  }, [data, monthCurrent, prevMonthDate])

  const hasFilter = !!(
    query ||
    categoryGroup !== 'all' ||
    (showHistory ? historyTable.isDirty : table.isDirty)
  )
  const emptyFiltered = data.some(inView)
  const emptyProps = {
    icon: 'layers',
    title: 'Sin lotes de producción registrados',
    description: emptyFiltered
      ? undefined
      : 'Agrega tu primer lote de producción o impórtalos desde una plantilla.',
    filtered: emptyFiltered,
  }

  if (loading) return <PageSkeleton label="Cargando producción…" />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const doExport = async () => {
    setExportBusy(true)
    try {
      if (exportTarget === 'historial') {
        exportHistoryCsv()
        showToast(
          `${historyRows.length} ${historyRows.length === 1 ? 'movimiento exportado' : 'movimientos exportados'} a CSV`,
        )
        logCsvActivity('exportacion', 'produccion', historyRows.length)
        if (exportApprovalId) consumeExportApproval(exportApprovalId)
        setShowExportConfirm(false)
        return
      }
      downloadFile(
        `produccion_${new Date().toISOString().slice(0, 10)}.csv`,
        rowsToCSV(filtered, userNameOf, facilityName, unitCostOf, originOf, availableOf),
      )
      showToast(
        `${filtered.length} ${filtered.length === 1 ? 'lote exportado' : 'lotes exportados'} a CSV`,
      )
      logCsvActivity('exportacion', 'produccion', filtered.length)
      if (exportApprovalId) consumeExportApproval(exportApprovalId)
      setShowExportConfirm(false)
    } finally {
      setExportBusy(false)
    }
  }

  const onExportClick = async (target: 'activos' | 'historial' = 'activos') => {
    // Not the write guard: an overdue or cancelled account still exports.
    if (isExportBlocked) {
      setBlockModal(true)
      return
    }
    if (!canExport) {
      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
      return
    }
    setExportTarget(target)
    // The server decides who needs approval: a Profesional or Enterprise
    // admin is approved on the spot (`checkExportApproval`).
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('produccion')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    setExportApprovalId(id)
    setShowExportConfirm(true)
  }

  const exportHistoryCsv = () => {
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const headers = [
      'Identificador del lote',
      'Nombre del lote',
      'Tipo de producto',
      'Tipo de movimiento',
      'Cantidad movida',
      'Unidad',
      'Existencia anterior',
      'Existencia nueva',
      'Fecha del movimiento',
      'Motivo del movimiento',
      'Responsable',
      'Notas del movimiento',
    ]
    const content = [
      headers,
      ...historyRows.map((h) => [
        h.batchCode ?? '',
        h.batchName ?? '',
        h.producto,
        HISTORY_KIND_LABEL[h.kind],
        h.quantity,
        h.unidad,
        h.before,
        h.after,
        h.date,
        h.reason,
        userNameOf(h.user) ?? '',
        h.note ?? '',
      ]),
    ]
      .map((line) => line.map(esc).join(','))
      .join('\n')
    downloadFile(
      `historial_produccion_${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + content,
    )
  }

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      {/* Page header */}
      <PageHeader
        title="Lotes de producción"
        subtitle="Registra lo que produce tu finca (leche, huevos, carne, cosechas y más) en lotes, con su cantidad, horas de trabajo e insumos usados. TerraCore calcula el costo total y por unidad, y descuenta los insumos del inventario."
      />

      {/* KPI cards */}
      <SummaryCards>
        {(open) => (
          <>
            <KpiCard
              label="Producción este mes"
              value={fmtQty(totalCurrentMonth)}
              icon={<Icon name="package" size={20} />}
              status={{ kind: 'compare', value: totalCurrentMonth, reference: totalPrevMonth }}
            >
              <KpiDistribution
                label="Productos de este mes"
                open={open}
                empty={<KpiEmpty>Ningún lote de producción registrado este mes</KpiEmpty>}
                note="Los tres productos con más cantidad registrada este mes."
                items={top3Current.map(([p, qty]) =>
                  productChip(p, fmtQty(qty), productLotsTooltip(p, monthCurrent)),
                )}
              />
            </KpiCard>
            <KpiCard
              label="Mes anterior"
              value={fmtQty(totalPrevMonth)}
              icon={<Icon name="calendar-days" size={20} />}
              status={{ kind: 'info' }}
            >
              <KpiDistribution
                label="Productos del mes anterior"
                open={open}
                empty={<KpiEmpty>Ningún lote de producción registrado el mes anterior</KpiEmpty>}
                note="Los tres productos con más cantidad registrada el mes anterior."
                items={top3Prev.map(([p, qty]) =>
                  productChip(p, fmtQty(qty), productLotsTooltip(p, prevMonthDate)),
                )}
              />
            </KpiCard>
            <KpiCard
              label="Variación vs. mes anterior"
              value={
                variationPct == null
                  ? '-'
                  : variationPct > 0
                    ? `+${variationPct.toFixed(0)}%`
                    : variationPct < 0
                      ? `${variationPct.toFixed(0)}%`
                      : '0%'
              }
              icon={
                <Icon
                  name={variationPct != null && variationPct < 0 ? 'trending-down' : 'trending-up'}
                  size={20}
                />
              }
              status={{ kind: 'sign', value: variationPct }}
            >
              <KpiDistribution
                label="Este mes y el anterior"
                open={open}
                empty={
                  <KpiEmpty>
                    Ningún lote de producción registrado en este mes ni el anterior
                  </KpiEmpty>
                }
                note="Cantidad total de este mes frente a la del mes anterior."
                items={[
                  {
                    ...periodChip('este-mes', 'Este mes', fmtQty(totalCurrentMonth)),
                    tooltip: (
                      <ChartTooltip
                        title={`Productos principales · ${monthName(monthCurrent)} / ${monthName(prevMonthDate)}`}
                        rows={mvmRows.slice(0, 3).map((row) => ({
                          label: row.producto,
                          value: `${fmtQty(row.actual)} ${row.unidad} / ${fmtQty(row.anterior)} ${row.unidad} · ${row.delta > 0 ? '+' : ''}${row.delta.toFixed(0)}%`,
                        }))}
                      />
                    ),
                  },
                  {
                    ...periodChip('mes-anterior', 'Mes ant.', fmtQty(totalPrevMonth)),
                    tooltip: (
                      <ChartTooltip
                        title={`Productos principales · ${monthName(monthCurrent)} / ${monthName(prevMonthDate)}`}
                        rows={mvmRows.slice(0, 3).map((row) => ({
                          label: row.producto,
                          value: `${fmtQty(row.actual)} ${row.unidad} / ${fmtQty(row.anterior)} ${row.unidad} · ${row.delta > 0 ? '+' : ''}${row.delta.toFixed(0)}%`,
                        }))}
                      />
                    ),
                  },
                ]}
              />
            </KpiCard>
            <KpiCard
              label="Promedio diario"
              value={fmtQty(avgDaily)}
              icon={<Icon name="gauge" size={20} />}
              status={{ kind: 'info' }}
            >
              <KpiDistribution
                label="Mejor día"
                open={open}
                empty={<KpiEmpty>Ninguna cantidad de productos registrada en el período</KpiEmpty>}
                note="Cantidad de productos por día del período elegido abajo."
                items={[
                  bestDay
                    ? periodChip(
                        'mejor-dia',
                        'Mejor día',
                        `${fmtFecha(bestDay.fecha)} · ${fmtQty(bestDay.total)}`,
                        <ChartTooltip
                          title={`Productos del ${fmtFecha(bestDay.fecha)}`}
                          rows={Object.entries(
                            inRange
                              .filter((row) => row.fecha === bestDay.fecha)
                              .reduce<Record<string, number>>((totals, row) => {
                                totals[row.producto] = (totals[row.producto] ?? 0) + row.cantidad
                                return totals
                              }, {}),
                          )
                            .sort((a, b) => b[1] - a[1])
                            .slice(0, 5)
                            .map(([product, quantity]) => ({
                              label: product,
                              value: fmtQty(quantity),
                            }))}
                        />,
                      )
                    : periodChip('dias', 'Días con datos', inRange.length),
                ]}
              />
            </KpiCard>
          </>
        )}
      </SummaryCards>

      {/* Period selector */}
      <PeriodBar
        period={period}
        setPeriod={setPeriod}
        customFrom={customFrom}
        customTo={customTo}
        setCustomFrom={setCustomFrom}
        setCustomTo={setCustomTo}
        options={PRODUCTION_PERIODS}
        max={TODAY}
      />

      {/* Charts: the series over time and the share of each product, side by side when they fit */}
      <div
        key={period}
        className="grid grid-cols-1 items-start gap-4 animate-tc-fade-up min-[1350px]:grid-cols-[2fr_1fr]"
      >
        <SectionCard
          className="min-w-0"
          title={granularity === 'month' ? 'Producción por mes' : 'Producción por semana'}
          subtitle={`${fmtFecha(range.from)} a ${fmtFecha(range.to)} · ${productosEnRango.length} ${
            productosEnRango.length === 1 ? 'producto' : 'productos'
          }`}
        >
          <ChartFilterBar>
            <ChartChipGroup label="Tipo de gráfico">
              <Chip active={chartMode === 'stacked'} onClick={() => setChartMode('stacked')}>
                Barras
              </Chip>
              <Chip active={chartMode === 'lines'} onClick={() => setChartMode('lines')}>
                Líneas
              </Chip>
            </ChartChipGroup>
            {productosEnRango.length > 1 && (
              <ChartChipGroup label="Producto">
                {productosEnRango.map((p) => (
                  <Chip
                    key={p}
                    active={!hiddenProducts.includes(p)}
                    onClick={() =>
                      setHiddenProducts((h) =>
                        h.includes(p) ? h.filter((x) => x !== p) : [...h, p],
                      )
                    }
                  >
                    {p}
                  </Chip>
                ))}
              </ChartChipGroup>
            )}
          </ChartFilterBar>
          {chartProducts.length === 0 ? (
            <EmptyState
              icon="trending-up"
              title="Sin producción en el período"
              description={
                productosEnRango.length === 0
                  ? 'Aquí verás la cantidad producida de cada producto en el período elegido.'
                  : 'Aquí verás los productos que elijas arriba.'
              }
              illustration={<BarChartPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <SeriesChart
              key={`${chartMode}-${granularity}`}
              kind={chartMode}
              data={barData}
              series={chartProducts.map((p) => ({ key: p, label: p, color: productColor(p) }))}
              formatValue={(v) => fmtQty(v)}
            />
          )}
        </SectionCard>

        <SectionCard
          className="min-w-0"
          title="Distribución por producto"
          subtitle={`Qué parte de los ${inRange.length} ${
            inRange.length === 1 ? 'lote' : 'lotes'
          } del período es de cada producto, y cuánto produjo`}
        >
          {donutData.length === 0 ? (
            <EmptyState
              icon="pie-chart"
              title="Sin lotes en el período"
              description="Aquí verás qué parte de los lotes del período es de cada producto."
              illustration={<DonutPlaceholder />}
              className="flex-1 justify-center"
            />
          ) : (
            <DonutChart slices={donutData} total={inRange.length} totalLabel="LOTES" />
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-4">
        <SectionCard
          title="Comparación con el mes anterior"
          subtitle={`Cuánto produjiste de cada producto en ${monthName(monthCurrent)} frente a ${monthName(prevMonthDate)}. El cambio es la diferencia en porcentaje.`}
        >
          {mvmRows.length === 0 ? (
            <EmptyState
              icon="calendar-days"
              title={`Sin producción en ${monthName(prevMonthDate)} ni en ${monthName(monthCurrent)}`}
              description="Aquí verás cada producto de este mes frente al anterior."
              className="flex-1 justify-center"
            />
          ) : (
            <MonthComparisonTable
              rows={mvmRows}
              current={monthName(monthCurrent)}
              previous={monthName(prevMonthDate)}
            />
          )}
        </SectionCard>

        {/* Table area */}
        <ListPanel
          actions={
            <ModuleActions
              {...tabActions}
              persistClearFilters
              persistExport
              selectedCount={showHistory ? 0 : selectedIds.size}
              onDeleteSelected={
                !showHistory && canDelete
                  ? () => guard(() => setModal({ kind: 'bulk-delete' }))
                  : undefined
              }
              itemLabel={['lote', 'lotes']}
              onClearFilters={clearAll}
              hasActiveFilter={hasFilter}
              onImport={
                canImport && canImportCsv
                  ? () => guard(() => setModal({ kind: 'import' }))
                  : undefined
              }
              exportLocked={csvExportLocked}
              onExport={
                canExportCsv
                  ? showHistory
                    ? () => onExportClick('historial')
                    : () => onExportClick('activos')
                  : undefined
              }
              exportDisabled={
                showHistory ? historyRows.length === 0 : filtered.length === 0 || exportBusy
              }
            />
          }
          toolbar={
            <ListPanelHeader centered>
              <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
                <SearchField
                  placeholder="Buscar lote, producto, responsable, insumo…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  variant="toolbar"
                />
              </div>
              <Segmented
                ariaLabel="Existencias"
                value={showHistory ? 'historial' : stockView}
                onValueChange={(v) => {
                  // The Rama dropdown only shows in Disponibles.
                  if (v !== 'open') setCategoryGroup('all')
                  if (v === 'historial') {
                    setShowHistory(true)
                    setPage(1)
                  } else {
                    setShowHistory(false)
                    switchStockView(v as StockView)
                  }
                }}
                className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
              >
                <Segment value="open">
                  <Icon name="package-check" size={15} /> Disponibles
                </Segment>
                <Segment value="closed">
                  <Icon name="package-minus" size={15} /> Agotados y anulados
                </Segment>
                <Segment value="historial">
                  <Icon name="history" size={15} /> Historial
                </Segment>
              </Segmented>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {showHistory ? (
                  <ChipGroup
                    label="Tipo de movimiento"
                    all={{
                      active: listOf(historyTable.filters.movimiento).length === 0,
                      count: historySearched.length,
                      onClick: () => historyTable.setFilter('movimiento', []),
                    }}
                  >
                    {HISTORY_KINDS.map((k) => (
                      <Chip
                        key={k}
                        active={listOf(historyTable.filters.movimiento).includes(k)}
                        count={historySearched.filter((h) => h.kind === k).length}
                        className="shrink-0 max-md:h-9"
                        onClick={() =>
                          historyTable.setFilter(
                            'movimiento',
                            toggleIn(historyTable.filters.movimiento, k),
                          )
                        }
                      >
                        {HISTORY_KIND_LABEL[k]}
                      </Chip>
                    ))}
                  </ChipGroup>
                ) : stockView === 'closed' ? (
                  <ChipGroup
                    label="Estado de producción"
                    all={{
                      active: listOf(colFilters.estado).length === 0,
                      count: data.filter(inView).length,
                      onClick: () => setColFilter('estado', []),
                    }}
                  >
                    {CLOSED_STATUSES.map((st) => (
                      <Chip
                        key={st}
                        active={listOf(colFilters.estado).includes(st)}
                        count={data.filter((r) => stateOf(r) === st).length}
                        className="shrink-0 max-md:h-9"
                        onClick={() => setColFilter('estado', toggleIn(colFilters.estado, st))}
                      >
                        {BATCH_STATUS_LABEL[st]}
                      </Chip>
                    ))}
                  </ChipGroup>
                ) : (
                  <ChipGroup
                    label="Rama productiva"
                    all={{
                      active: categoryGroup === 'all',
                      count: data.length,
                      onClick: () => {
                        setCategoryGroup('all')
                        setPage(1)
                      },
                    }}
                  >
                    {CATEGORY_GROUPS.map((g) => (
                      <Chip
                        key={g}
                        active={categoryGroup === g}
                        count={data.filter((r) => isInCategoryGroup(r.rama, g)).length}
                        className="shrink-0 max-md:h-9"
                        onClick={() => {
                          setCategoryGroup(g)
                          setPage(1)
                        }}
                      >
                        {CATEGORY_GROUP_LABEL[g]}
                      </Chip>
                    ))}
                  </ChipGroup>
                )}
              </div>
            </ListPanelHeader>
          }
          footer={
            (showHistory ? historyRows.length : filtered.length) > 0 && (
              <Pagination
                total={showHistory ? historyRows.length : filtered.length}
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
          {showHistory && (
            <>
              <div className="lg:px-4 lg:pt-4 lg:pb-3">
                <HistoryNotice
                  shown={historyRows.length}
                  total={historySearched.length}
                  noun={['movimiento', 'movimientos']}
                >
                  Cada entrada, venta, salida, ajuste y anulación de tus lotes, con su motivo.
                </HistoryNotice>
              </div>
              <DataTable
                isEmpty={historyRows.length === 0}
                emptyState={
                  <EmptyState
                    icon="history"
                    title="Sin movimientos de lotes"
                    description={
                      historySearched.length > 0
                        ? undefined
                        : 'Aquí verás cada lote registrado y lo que salió de él.'
                    }
                    filtered={historySearched.length > 0}
                  />
                }
              >
                <DataHead>
                  <ColumnHeads columns={historyColumns} controls={historyTable} />
                </DataHead>
                <tbody>
                  {historyPage.map((h) => (
                    <DataRow key={h.id}>
                      <NameCell
                        icon={<ProductionTypeIcon tipo={h.producto} />}
                        name={h.batchName || h.batchCode || 'Sin ID aún'}
                        code={h.batchName ? h.batchCode || 'Sin ID aún' : undefined}
                      />
                      <td className={TD}>{HISTORY_KIND_LABEL[h.kind]}</td>
                      <td className={TD}>{h.producto}</td>
                      <QtyCell
                        value={`${h.kind === 'entrada' || h.after > h.before ? '+' : '-'}${fmtQty(h.quantity)}`}
                        unit={h.unidad}
                      />
                      <QtyCell value={fmtQty(h.before)} />
                      <QtyCell value={fmtQty(h.after)} />
                      <DateCell value={fmtFecha(h.date)} className="text-foreground" />
                      <td className={TD}>{h.reason || '-'}</td>
                      <td className={TD}>{userNameOf(h.user) ?? '-'}</td>
                      <NoteCell note={h.note || null} maxWidthClass="max-w-[200px]" />
                      <ActionsCell>
                        <RowActions
                          extra={
                            batchByUuid.has(h.batchId)
                              ? [
                                  {
                                    key: 'view',
                                    icon: 'eye',
                                    label: `Ver lote ${h.batchCode || h.batchName || ''}`.trim(),
                                    title: 'Ver lote',
                                    onClick: () => openBatch(batchByUuid.get(h.batchId)!, true),
                                  },
                                ]
                              : []
                          }
                        />
                      </ActionsCell>
                    </DataRow>
                  ))}
                </tbody>
              </DataTable>
            </>
          )}

          {!showHistory && (
            <>
              {/* Mobile filters (< lg) */}
              <MobileListFilters
                columns={columns}
                controls={table}
                filters={
                  stockView === 'closed'
                    ? ['producto', 'estado', 'responsable']
                    : ['producto', 'responsable']
                }
                sorts={
                  stockView === 'closed'
                    ? ['fecha', 'cantidad', 'voidedAt']
                    : ['cantidad', 'disponible', 'fecha']
                }
              />

              {filtered.length === 0 && <EmptyState {...emptyProps} />}

              {/* Mobile card list */}
              <div
                className={cn(
                  'lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-3 content-start',
                  filtered.length === 0 && 'hidden',
                )}
              >
                {paginated.map((r) => (
                  <div
                    key={r._uuid}
                    {...lockedRowProps(rowLock(r))}
                    className={cn(
                      'bg-card border border-border rounded-xl p-4',
                      selectedIds.has(r._uuid) && 'border-primary bg-primary-50',
                      rowLock(r) && LOCKED_ROW_CLASS,
                    )}
                  >
                    <div className="mb-2">
                      <div className="flex items-center gap-2 mb-1.5">
                        {canDelete && (
                          <Checkbox
                            checked={selectedIds.has(r._uuid)}
                            onCheckedChange={(checked) =>
                              setSelectedIds((s) => {
                                const n = new Set(s)
                                if (checked) n.add(r._uuid)
                                else n.delete(r._uuid)
                                return n
                              })
                            }
                          />
                        )}
                        <p className="font-mono text-xs font-medium text-foreground inline-flex items-center gap-0">
                          <button
                            type="button"
                            onClick={() => openBatch(r)}
                            className="cursor-pointer text-left hover:text-primary"
                          >
                            {r.id || 'Sin ID aún'}
                          </button>
                          <DirtyIndicator isDirty={r._dirty} />
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2.5">
                        <ProductionTypeIcon tipo={r.producto} rama={batchBranch(r)} size={36} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {r.nombre || r.productoNombre || r.producto}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">{r.producto}</p>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 mb-3">
                      <div>
                        <p className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                          Cantidad
                        </p>
                        <p className="font-semibold tabular-nums text-foreground text-sm">
                          {r.cantidad.toLocaleString('es-CO')}{' '}
                          <span className="text-xs text-muted-foreground font-normal">
                            {r.unidad}
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                          Fecha
                        </p>
                        <p className="text-foreground text-sm">{fmtFecha(r.fecha)}</p>
                      </div>
                    </div>
                    {hasActions && (
                      <div className="flex gap-2 border-t border-muted pt-3">
                        {canWrite && r.estado !== 'anulado' && (
                          <Button
                            variant="outline"
                            size="md"
                            fullWidth
                            iconLeft={<Icon name="pencil" size={14} />}
                            onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <DeleteButton
                            size="md"
                            fullWidth
                            onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Table: hidden on mobile/tablet */}
              <DataTable
                className="hidden lg:block"
                isEmpty={filtered.length === 0}
                emptyState={null}
              >
                <DataHead>
                  {canDelete && (
                    <SelectAllTh checked={allSelectedOnPage} onChange={toggleSelectPage} />
                  )}
                  <ColumnHeads columns={columns} controls={table} skip={skippedCols} />
                </DataHead>
                <tbody>
                  {paginated.map((r) => (
                    <DataRow key={r._uuid} selected={selectedIds.has(r._uuid)} lock={rowLock(r)}>
                      {canDelete && (
                        <SelectCell
                          label={r.id || r.nombre || 'lote'}
                          checked={selectedIds.has(r._uuid)}
                          onChange={() =>
                            setSelectedIds((s) => {
                              const n = new Set(s)
                              if (n.has(r._uuid)) n.delete(r._uuid)
                              else n.add(r._uuid)
                              return n
                            })
                          }
                        />
                      )}
                      <ColumnCells<LoteProd, ProdTableColKey>
                        columns={columns}
                        skip={skippedCols}
                        cells={{
                          id: <IdCell dirty={r._dirty}>{r.id || 'Sin ID aún'}</IdCell>,
                          nombre: (
                            <NameCell
                              icon={<ProductionTypeIcon tipo={r.producto} rama={batchBranch(r)} />}
                              name={r.nombre || '-'}
                              onOpen={() => openBatch(r)}
                            />
                          ),
                          rama: <td className={TD}>{batchBranch(r)}</td>,
                          producto: <td className={TD}>{r.producto}</td>,
                          productoNombre: <td className={TD}>{r.productoNombre || '-'}</td>,
                          fecha: <DateCell value={fmtFecha(r.fecha)} className="text-foreground" />,
                          origen: (
                            <td className={cn(TD, 'max-w-[220px] break-words')}>
                              {originOf(r) || '-'}
                            </td>
                          ),
                          ubicacion: <td className={TD}>{r.ubicacion || '-'}</td>,
                          sede: <td className={TD}>{facilityName(r.facility) ?? '-'}</td>,
                          cantidad: (
                            <QtyCell value={r.cantidad.toLocaleString('es-CO')} unit={r.unidad} />
                          ),
                          area: (
                            <QtyCell
                              value={r.area == null ? '-' : commaDecimal(r.area)}
                              unit={r.area != null ? 'ha' : undefined}
                            />
                          ),
                          disponible: (
                            <QtyCell
                              value={availableOf(r).toLocaleString('es-CO')}
                              unit={r.unidad}
                            />
                          ),
                          estado: (
                            <td className={TD}>
                              <Badge tone={STATUS_TONE[stateOf(r)]}>
                                {BATCH_STATUS_LABEL[stateOf(r)]}
                              </Badge>
                            </td>
                          ),
                          voidedAt: <DateCell value={r.voidedAt ? r.voidedAt.slice(0, 10) : '-'} />,
                          voidReason: (
                            <td className={cn(TD, 'max-w-[200px] truncate text-muted-foreground')}>
                              {r.voidReason || '-'}
                            </td>
                          ),
                          insumos: (
                            <td className={cn(TD, 'max-w-[260px]')}>
                              <ExpandableSupplies supplies={r.suppliesUsed} />
                            </td>
                          ),
                          costo: (
                            <MoneyCell
                              value={r.costo == null ? '-' : fmtCOP(r.costo)}
                              tone="expense"
                            />
                          ),
                          costoTotal: (
                            <MoneyCell
                              value={fmtCOP(batchProductionCost(r, unitCostOf).total)}
                              tone="expense"
                            />
                          ),
                          costoUnidad: (
                            <MoneyCell
                              value={(() => {
                                const u = batchProductionCost(r, unitCostOf).perUnit
                                return u != null ? fmtCOP(u) : '-'
                              })()}
                              tone="expense"
                            />
                          ),
                          sale_price: (
                            <MoneyCell
                              value={r.sale_price == null ? '-' : fmtCOP(r.sale_price)}
                              tone="income"
                            />
                          ),
                          responsable: (
                            <td className={TD}>
                              {(teamUsers.find((u) => u._uuid === r.responsable)?.nombre ??
                                r.responsable) ||
                                '-'}
                            </td>
                          ),
                          horas: <QtyCell value={r.horas == null ? '-' : r.horas} />,
                          created_at: <CreatedAtCell value={r.createdAt} />,
                          notas: <NoteCell note={r.notas || null} maxWidthClass="max-w-[200px]" />,
                          acciones: (
                            <ActionsCell>
                              <RowActions
                                extra={batchRowActions(r)}
                                edit={
                                  canWrite && r.estado !== 'anulado'
                                    ? {
                                        label: `Editar ${r.id || r.nombre}`,
                                        title: isBlocked ? BLOCKED_TIP : 'Editar',
                                        onClick: () =>
                                          guard(() => setModal({ kind: 'edit', row: r })),
                                      }
                                    : undefined
                                }
                                remove={
                                  canDelete
                                    ? {
                                        label: `Eliminar ${r.id || r.nombre}`,
                                        title: isBlocked ? BLOCKED_TIP : 'Eliminar',
                                        onClick: () =>
                                          guard(() => setModal({ kind: 'delete', row: r })),
                                      }
                                    : undefined
                                }
                              />
                            </ActionsCell>
                          ),
                        }}
                      />
                    </DataRow>
                  ))}
                </tbody>
              </DataTable>
            </>
          )}
        </ListPanel>
        {/* end table area */}
      </div>
      {/* end mid section */}

      {/* Modals */}
      {modal &&
        createPortal(
          <ModalLayer
            className="z-50 md:p-6 bg-primary-900/40"
            onBackdropClick={() => setModal(null)}
          >
            {modal.kind === 'exit' || modal.kind === 'adjust' ? (
              (() => {
                const Stock = modal.kind === 'exit' ? BatchExitModal : BatchAdjustModal
                return (
                  <Stock
                    batch={modal.row}
                    available={availableOf(modal.row)}
                    onCancel={() => setModal(null)}
                    onSave={async (d) => {
                      try {
                        await createMovement(d)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                        return
                      }
                      finishModal()
                      showToast(d.kind === 'ajuste' ? 'Existencias ajustadas' : 'Salida registrada')
                    }}
                  />
                )
              })()
            ) : modal.kind === 'void' ? (
              <BatchVoidModal
                batch={modal.row}
                onCancel={() => setModal(null)}
                onConfirm={async (reason) => {
                  try {
                    await voidBatch(modal.row, reason)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                    return
                  }
                  finishModal()
                  showToast(`Lote ${modal.row.id} anulado`)
                }}
              />
            ) : modal.kind === 'import' ? (
              <ProduccionImportModal
                users={teamUsers}
                facilities={facilities}
                onCancel={() => setModal(null)}
                onImport={importRows}
              />
            ) : modal.kind === 'bulk-delete' ? (
              <DeleteConfirmCard
                title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'lote' : 'lotes'}`}
                question={
                  <>
                    ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                    {selectedIds.size === 1 ? 'lote' : 'lotes'} del registro?
                  </>
                }
                guidance={`Úsalo solo si ${selectedIds.size === 1 ? 'lo cargaste' : 'los cargaste'} por error: los insumos que ${selectedIds.size === 1 ? 'consumió vuelven' : 'consumieron vuelven'} al stock y su venta y su costo salen del estado de resultados.`}
                busy={bulkDeleting}
                onCancel={() => setModal(null)}
                onConfirm={async () => {
                  setBulkDeleting(true)
                  const ids = [...selectedIds]
                  try {
                    await bulkDeleteLotesHook(ids)
                    setSelectedIds(new Set())
                    finishModal()
                    showToast(
                      `${ids.length} ${ids.length === 1 ? 'lote eliminado' : 'lotes eliminados'}`,
                    )
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                    // A 403 does not change by asking again (the token says
                    // admin, the server says otherwise): close the
                    // confirmation and drop the selection instead of
                    // leaving a button that can only fail the same way.
                    // Any other failure keeps both, so it can be retried.
                    if (e instanceof ApiError && e.status === 403) {
                      setSelectedIds(new Set())
                      finishModal()
                    }
                  } finally {
                    setBulkDeleting(false)
                  }
                }}
              />
            ) : modal.kind === 'new' ? (
              <BatchForm
                title="Nuevo lote de producción"
                subtitle="Qué obtuviste, de dónde salió, cuánto y cuánto costó."
                facilities={facilities}
                defaultFacility={defaultFacility}
                teamUsers={teamUsers}
                insumos={insumos}
                crops={crops}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (row) => {
                  let result
                  try {
                    result = await create(row)
                  } catch (e) {
                    showToast(createErrorMessage(e), 'error')
                    return
                  }
                  finishModal()
                  showToast(createdBatchMessage(row, result))
                }}
              />
            ) : modal.kind === 'edit' ? (
              <BatchForm
                title={`Editar lote ${modal.row.id}`}
                subtitle="Modifica los campos y guarda los cambios."
                facilities={facilities}
                defaultFacility={defaultFacility}
                initial={modal.row}
                available={availableOf(modal.row)}
                teamUsers={teamUsers}
                insumos={insumos}
                crops={crops}
                isAdmin={isAdmin}
                currentUserId={currentUserId}
                onCancel={() => setModal(null)}
                onSave={async (row) => {
                  // The server moves the stock with the batch: it takes or
                  // gives back the difference in the consumption of each supply
                  // in the same write. Nothing is adjusted from here.
                  try {
                    await update(row, isAdmin)
                  } catch (e) {
                    showToast(updateErrorMessage(e), 'error')
                    return
                  }
                  finishModal()
                  showToast(`Lote ${row.id} actualizado`)
                }}
              />
            ) : (
              <DeleteConfirmCard
                title="Eliminar lote"
                question={
                  <>
                    ¿Seguro que quieres eliminar el lote <strong>{modal.row.id}</strong> (
                    {modal.row.producto}, {fmtFecha(modal.row.fecha)})?
                  </>
                }
                guidance="Úsalo solo si lo cargaste por error: los insumos que consumió vuelven al stock y su venta y su costo salen del estado de resultados."
                onCancel={() => setModal(null)}
                onConfirm={async () => {
                  try {
                    await remove(modal.row._uuid)
                    finishModal()
                    if (selectedBatch?._uuid === modal.row._uuid) setSelectedBatch(null)
                    showToast(`Lote ${modal.row.id} eliminado`)
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                  }
                }}
              />
            )}
          </ModalLayer>,
          document.body,
        )}

      {/* Hidden, not closed, under a modal opened from it: leaving that modal shows it again. */}
      {freshBatch && !modal && (
        <BatchDetailModal
          batch={freshBatch}
          isOpen
          onClose={() => setSelectedBatch(null)}
          resolveUser={(uuid) => userNameOf(uuid) ?? uuid}
          resolveFacility={facilityName}
          origin={originOf(freshBatch)}
          available={availableOf(freshBatch)}
          stockLines={stockLinesOf(freshBatch)}
          unitCostOf={unitCostOf}
          onExit={
            !batchReadOnly && canWrite
              ? (batch) => {
                  guard(() => setModal({ kind: 'exit', row: batch }))
                }
              : undefined
          }
          onAdjust={
            !batchReadOnly && canWrite
              ? (batch) => {
                  guard(() => setModal({ kind: 'adjust', row: batch }))
                }
              : undefined
          }
          onVoid={
            !batchReadOnly && canDelete
              ? (batch) => {
                  guard(() => setModal({ kind: 'void', row: batch }))
                }
              : undefined
          }
          onDeleteMovement={
            !batchReadOnly && canDelete
              ? async (m) => {
                  if (isBlocked || isReadOnly) {
                    guard(() => {})
                    return
                  }
                  try {
                    await removeMovement(m.id)
                    showToast(m.kind === 'ajuste' ? 'Ajuste eliminado' : 'Salida eliminada')
                  } catch (e) {
                    showToast(e instanceof Error ? e.message : String(e), 'error')
                    throw e
                  }
                }
              : undefined
          }
          onEdit={
            !batchReadOnly && canWrite
              ? (batch) => {
                  guard(() => setModal({ kind: 'edit', row: batch }))
                }
              : undefined
          }
          onDelete={
            !batchReadOnly && canDelete
              ? (_uuid) => {
                  guard(() => setModal({ kind: 'delete', row: freshBatch }))
                }
              : undefined
          }
        />
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="produccion"
          rowCount={exportTarget === 'historial' ? historyRows.length : filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}
      {showExportConfirm && (
        <ExportConfirmModal
          module="produccion"
          rowCount={exportTarget === 'historial' ? historyRows.length : filtered.length}
          busy={exportBusy}
          onClose={() => setShowExportConfirm(false)}
          onConfirm={doExport}
        />
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────────
export function ProduccionPage() {
  return (
    <AppLayout activeNav="produccion">
      <ProduccionContent />
    </AppLayout>
  )
}
