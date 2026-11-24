import { commaDecimal } from '@/components/shared/importCommon'
import { useInitialSearch } from '@/hooks/useInitialSearch'
import { FormGrid } from '@/components/molecules/form-grid'
import { useCallback, useState, useMemo, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { HistoryNotice } from '@/components/shared/HistoryNotice'
import { ListPanel, ListPanelFooter, ListPanelHeader } from '@/components/shared/ListPanel'
import { DeleteConfirmModal } from '@/components/molecules/delete-confirm-modal'
import { PageSkeleton, TableSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { HerramientasImportModal } from './herramientasImport'
import {
  TOOL_FIELD_ORDER,
  TOOL_EXPORT_HEADERS,
  TOOL_NOTES_MAX,
  DUPLICATE_TOOL_CODE_MSG,
  type ToolFieldKey,
} from './importSpecs'
import { orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { facilityFieldState } from '@/lib/facilityField'
import { FormFacility, FormField, FormModal, NotesField } from '@/components/molecules/form-modal'
import { ModalOverlay } from '@/components/molecules/modal-shell'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { matchesIdFormat } from '@/components/shared/importCommon'
import type { Condicion, Herramienta } from '@/features/herramientas/types'
import { Pagination } from '@/components/shared/Pagination'
import { usePagination } from '@/hooks/usePagination'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { importHerramientas } from '@/features/herramientas/herramientasService'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ExportConfirmModal } from '@/components/ExportConfirmModal'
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
import { Chip, ChipGroup } from '@/components/ui/chip'
import { IconButton } from '@/components/ui/icon-button'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { SearchField } from '@/components/molecules/search-field'
import { NumberInput } from '@/components/ui/number-input'
import { EmptyState } from '@/components/molecules/empty-state'
import { CustomSelect, DatePickerInput, INPUT_MOBILE } from '@/components/shared/form-fields'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { useTabActions } from '@/hooks/useTabActions'
import { cn } from '@/lib/utils'
import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import {
  ActionsCell,
  ColumnHeads,
  CreatedAtCell,
  DataHead,
  DataRow,
  DataTable,
  DateCell,
  IdCell,
  MoneyCell,
  NameCell,
  NoteCell,
  RowActions,
  SelectAllTh,
  SelectCell,
  TD,
} from '@/components/shared/DataTable'
import {
  col,
  columnSearchText,
  notesCol,
  plainCol,
  searchRows,
  useTableControls,
} from '@/components/shared/useTableControls'
import { ToolTypeIcon } from '@/components/ui/tool-type-icon'
import { formatCreatedAt } from '@/components/molecules/created-at-field'
import {
  DetailModal,
  DetailNote,
  DetailSection,
  InfoGrid,
  InfoTile,
} from '@/components/molecules/detail-modal'
import {
  useAllToolMaintenances,
  useToolMaintenances,
  type ToolMaintenance,
} from '@/hooks/useToolMaintenances'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useModalHistory } from '@/hooks/useModalHistory'

// ── Types ──────────────────────────────────────────────────────────────────

type ModalState =
  | { kind: 'new' }
  | { kind: 'detail'; row: Herramienta }
  | { kind: 'edit'; row: Herramienta }
  | { kind: 'delete'; row: Herramienta }
  | { kind: 'bulk-delete' }
  | { kind: 'import' }

// ── Constants ──────────────────────────────────────────────────────────────
const TODAY = new Date().toISOString().split('T')[0]
const CONDICIONES: Condicion[] = ['Bueno', 'Regular', 'En mantenimiento', 'Fuera de servicio']
const TOOL_DELETE_GUIDANCE =
  'Úsala solo si la cargaste por error: también quita su valor y su mantenimiento del estado de resultados. Si la herramienta se dañó o ya no la usas, cambia su condición a «Fuera de servicio» en «Editar».'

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
  const head = TOOL_EXPORT_HEADERS.join(',')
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
        r.motivoSalida ?? '',
        r.fechaSalida ?? '',
        commaDecimal(r.valorVenta),
        r.notaSalida ?? '',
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
  motivoSalida: string
  fechaSalida: string
  valorVenta: string
  notaSalida: string
}

function HerramientaForm({
  title,
  sub,
  initial,
  takenCodes = [],
  onCancel,
  onSave,
}: {
  title: string
  sub: string
  initial?: Herramienta
  /** Every tool code already used (`useTakenCodes('tools')`): the server refuses a repeated one. */
  takenCodes?: string[]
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
          motivoSalida: initial.motivoSalida ?? '',
          fechaSalida: initial.fechaSalida ?? '',
          valorVenta: initial.valorVenta == null ? '' : String(initial.valorVenta),
          notaSalida: initial.notaSalida ?? '',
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
          motivoSalida: '',
          fechaSalida: '',
          valorVenta: '',
          notaSalida: '',
        },
  )
  const initialRef = useRef(d)
  const set = (k: keyof HerramientaDraft, v: string) => setD((p) => ({ ...p, [k]: v }))
  // An old tool keeps a code from before the rule until its ID is edited.
  const idChanged = !initial || d.id !== initial.id
  const idError =
    !d.id.trim() || !idChanged
      ? null
      : !matchesIdFormat(d.id.trim(), 'HER')
        ? 'Usa el formato HER-NNN (ej: HER-016)'
        : takenCodes.includes(d.id.trim())
          ? DUPLICATE_TOOL_CODE_MSG
          : null
  const valid =
    d.id.trim() &&
    !idError &&
    d.nombre.trim() &&
    d.ultimoMantenimiento &&
    d.purchase_cost !== '' &&
    d.maintenance_cost !== '' &&
    (!d.motivoSalida || (d.fechaSalida && (d.motivoSalida !== 'venta' || d.valorVenta !== '')))
  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)

  return (
    <FormModal
      icon={initial ? 'pencil' : 'wrench'}
      title={title}
      subtitle={sub}
      onClose={onCancel}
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
                motivoSalida: (d.motivoSalida || null) as Herramienta['motivoSalida'],
                fechaSalida: d.fechaSalida || null,
                valorVenta: d.valorVenta === '' ? null : Number(d.valorVenta),
                notaSalida: d.notaSalida,
              })
            }
          />
        </>
      }
    >
      {orderFormFields<ToolFieldKey>(TOOL_FIELD_ORDER, {
        id: (
          <FormField id="tool-id" label="ID" required error={idError}>
            <Input
              id="tool-id"
              className={cn('font-mono', INPUT_MOBILE)}
              placeholder="HER-016"
              value={d.id}
              onChange={(e) => set('id', e.target.value.toUpperCase())}
            />
          </FormField>
        ),
        nombre: (
          <FormField id="tool-nombre" label="Nombre" required>
            <Input
              id="tool-nombre"
              className={INPUT_MOBILE}
              placeholder="Ej. Tractor John Deere"
              value={d.nombre}
              onChange={(e) => set('nombre', e.target.value)}
            />
          </FormField>
        ),
        condicion: (
          <FormField id="tool-condicion" label="Condición" required>
            <CustomSelect
              id="tool-condicion"
              value={d.condicion}
              options={[...CONDICIONES]}
              onChange={(v) => set('condicion', v as Condicion)}
            />
          </FormField>
        ),
        ultimoMantenimiento: (
          <FormField id="tool-mantenimiento" label="Último mantenimiento" required>
            <DatePickerInput
              id="tool-mantenimiento"
              value={d.ultimoMantenimiento}
              onChange={(v) => set('ultimoMantenimiento', v)}
              max={TODAY}
            />
          </FormField>
        ),
        purchase_cost: (
          <FormField id="tool-costo" label="Costo de adquisición (COP)" required>
            <NumberInput
              id="tool-costo"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="Ej. 800000 o 800000,50"
              value={d.purchase_cost}
              onValueChange={(nv) => set('purchase_cost', nv)}
            />
          </FormField>
        ),
        maintenance_cost: (
          <FormField id="tool-costo-mant" label="Costo último mant. (COP)" required>
            <NumberInput
              id="tool-costo-mant"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="Ej. 50000 o 50000,50"
              value={d.maintenance_cost}
              onValueChange={(nv) => set('maintenance_cost', nv)}
            />
          </FormField>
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
          <NotesField
            id="tool-notas"
            placeholder="Observaciones opcionales…"
            maxLength={TOOL_NOTES_MAX}
            value={d.notas}
            onChange={(v) => set('notas', v)}
          />
        ),
      })}
      {initial && (
        <div className="mt-4 border-t border-border pt-4">
          <p className="mb-3 text-sm font-semibold">Salida de la herramienta</p>
          <FormGrid>
            <FormField id="tool-exit-reason" label="Motivo" optional>
              <CustomSelect
                id="tool-exit-reason"
                value={d.motivoSalida}
                options={[
                  { value: '', label: 'Sin salida' },
                  { value: 'venta', label: 'Venta' },
                  { value: 'baja', label: 'Baja' },
                  { value: 'otro', label: 'Otro' },
                ]}
                onChange={(v) => set('motivoSalida', v)}
              />
            </FormField>
            {d.motivoSalida && (
              <FormField id="tool-exit-date" label="Fecha de salida" required>
                <DatePickerInput
                  id="tool-exit-date"
                  value={d.fechaSalida}
                  onChange={(v) => set('fechaSalida', v)}
                  max={TODAY}
                />
              </FormField>
            )}
            {d.motivoSalida === 'venta' && (
              <FormField id="tool-sale-value" label="Valor de venta" required>
                <NumberInput
                  id="tool-sale-value"
                  prefix="$"
                  value={d.valorVenta}
                  onValueChange={(v) => set('valorVenta', v)}
                />
              </FormField>
            )}
          </FormGrid>
          {d.motivoSalida && (
            <NotesField
              id="tool-exit-note"
              placeholder="Motivo o nota de salida…"
              maxLength={TOOL_NOTES_MAX}
              value={d.notaSalida}
              onChange={(v) => set('notaSalida', v)}
            />
          )}
        </div>
      )}
    </FormModal>
  )
}

const fmtCOP = (v?: number | null) => (v != null ? `$${Number(v).toLocaleString('es-CO')}` : '-')

// ── ToolDetailModal ────────────────────────────────────────────────────────
/** The info modal of a tool, on the shared `DetailModal` (same look as Insumos and Animales). */
/** A new maintenance of a tool: date, cost and notes. */
function MaintenanceForm({
  toolName,
  onCancel,
  onSave,
}: {
  toolName: string
  onCancel: () => void
  onSave: (draft: { date: string; cost: number; notes: string }) => Promise<void>
}) {
  const [date, setDate] = useState(TODAY)
  const [cost, setCost] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = !!date && date <= TODAY && cost !== ''
  return (
    <FormModal
      icon="wrench"
      title="Registrar mantenimiento"
      subtitle={toolName}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton
            disabled={!valid || busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onSave({ date, cost: Number(cost), notes: notes.trim() })
              } finally {
                setBusy(false)
              }
            }}
          />
        </>
      }
    >
      <FormField id="maint-date" label="Fecha" required>
        <DatePickerInput id="maint-date" value={date} onChange={setDate} max={TODAY} />
      </FormField>
      <FormField id="maint-cost" label="Costo (COP)" required>
        <NumberInput
          id="maint-cost"
          className={INPUT_MOBILE}
          prefix="$"
          placeholder="Ej. 50000 o 50000,50"
          value={cost}
          onValueChange={setCost}
        />
      </FormField>
      <NotesField
        id="maint-notes"
        placeholder="Qué se le hizo…"
        maxLength={TOOL_NOTES_MAX}
        value={notes}
        onChange={setNotes}
      />
    </FormModal>
  )
}

/** Every maintenance of the tool, newest first, with Registrar and Eliminar. */
function MaintenanceHistory({
  tool,
  canWrite,
  canDelete,
  guard,
}: {
  tool: Herramienta
  canWrite: boolean
  canDelete: boolean
  guard: (action: () => void) => void
}) {
  const { maintenances, create, remove } = useToolMaintenances(tool._uuid)
  const [adding, setAdding] = useState(false)
  const showToast = useToast()
  return (
    <DetailSection
      title={`Mantenimientos${maintenances.length > 0 ? ` (${maintenances.length})` : ''}`}
    >
      {maintenances.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin mantenimientos registrados.</p>
      ) : (
        <div
          className={cn(
            'flex flex-col rounded-xl border border-border',
            maintenances.length > 5 && 'max-h-[280px] overflow-y-auto',
          )}
        >
          {maintenances.map((m) => (
            <div
              key={m.id}
              className="flex items-start justify-between gap-3 border-b border-muted px-3.5 py-3 last:border-0"
            >
              <div className="min-w-0">
                <p className="inline-flex items-center text-sm font-medium tabular-nums text-foreground">
                  {fmtDate(m.date)}
                  <DirtyIndicator isDirty={m.pending} />
                </p>
                {m.notes && (
                  <p className="mt-0.5 text-xs leading-tight text-foreground/70">{m.notes}</p>
                )}
                {m.createdByName && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{m.createdByName}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-sm font-medium tabular-nums">{fmtCOP(m.cost)}</span>
                {canDelete && (
                  <IconButton
                    variant="ghost"
                    size="sm"
                    title="Eliminar"
                    aria-label={`Eliminar mantenimiento del ${fmtDate(m.date)}`}
                    onClick={() =>
                      guard(async () => {
                        try {
                          await remove(m.id)
                          showToast(`Mantenimiento del ${fmtDate(m.date)} eliminado`)
                        } catch (e) {
                          showToast(e instanceof Error ? e.message : String(e), 'error')
                        }
                      })
                    }
                  >
                    <Icon name="trash-2" size={15} />
                  </IconButton>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {canWrite && (
        <Button
          variant="outline"
          size="sm"
          iconLeft={<Icon name="plus" size={14} />}
          className="self-start"
          onClick={() => guard(() => setAdding(true))}
        >
          Registrar mantenimiento
        </Button>
      )}
      {adding && (
        <MaintenanceForm
          toolName={tool.nombre}
          onCancel={() => setAdding(false)}
          onSave={async (draft) => {
            try {
              await create(draft)
              setAdding(false)
              showToast(`Mantenimiento de ${tool.nombre} registrado`)
            } catch (e) {
              showToast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}
        />
      )}
    </DetailSection>
  )
}

function ToolDetailModal({
  tool,
  facilityName,
  onClose,
  onEdit,
  onDelete,
  canWrite,
  canDelete,
  guard,
}: {
  tool: Herramienta
  facilityName: string | null
  onClose: () => void
  onEdit?: () => void
  onDelete?: () => void
  canWrite: boolean
  canDelete: boolean
  guard: (action: () => void) => void
}) {
  return (
    <DetailModal
      icon={<ToolTypeIcon name={tool.nombre} size={48} />}
      title={tool.nombre}
      meta={tool.id}
      badge={<CondicionBadge value={tool.condicion} />}
      onClose={onClose}
      onEdit={onEdit}
      onDelete={onDelete}
    >
      <InfoGrid>
        <InfoTile icon="activity" label="Condición" value={tool.condicion} />
        <InfoTile
          icon="calendar"
          label="Último mantenimiento"
          value={<MaintenanceDate iso={tool.ultimoMantenimiento} />}
        />
        <InfoTile icon="wallet" label="Costo de compra" value={fmtCOP(tool.purchase_cost)} />
        <InfoTile icon="wrench" label="Costo último mant." value={fmtCOP(tool.maintenance_cost)} />
        <InfoTile
          icon="warehouse"
          label="Sede"
          value={tool.facility ? (facilityName ?? 'Sede no disponible') : 'Sin sede'}
        />
        <InfoTile
          icon="clock"
          label="Fecha de creación"
          value={(tool.createdAt && formatCreatedAt(tool.createdAt)) || '-'}
        />
      </InfoGrid>
      <MaintenanceHistory tool={tool} canWrite={canWrite} canDelete={canDelete} guard={guard} />
      <DetailNote note={tool.notas} />
    </DetailModal>
  )
}

// ── MantenimientosTab ──────────────────────────────────────────────────────
type GlobalToolMaintenance = ToolMaintenance & {
  toolObj: Herramienta
  toolName: string
  toolCode: string
  sede: string
}

type MaintenanceTabState = {
  hasFilter: boolean
  clear: () => void
  exportCsv: () => void
  exportDisabled: boolean
  exportRowCount: number
}

function MantenimientosTab({
  tools,
  facilityName,
  canDelete,
  guard,
  onOpenTool,
  onStateChange,
}: {
  tools: Herramienta[]
  facilityName: (id?: string | null) => string | null
  canDelete: boolean
  guard: (action: () => void) => void
  onOpenTool: (tool: Herramienta) => void
  onStateChange: (state: MaintenanceTabState | null) => void
}) {
  const { maintenances: allMaintenances, loading, remove } = useAllToolMaintenances()
  const showToast = useToast()

  const toolById = useMemo(() => new Map(tools.map((t) => [t._uuid, t])), [tools])

  const scopedRows = useMemo<GlobalToolMaintenance[]>(() => {
    const out: GlobalToolMaintenance[] = []
    for (const m of allMaintenances) {
      const t = toolById.get(m.tool)
      if (!t) continue
      out.push({
        ...m,
        toolObj: t,
        toolName: t.nombre,
        toolCode: t.id,
        sede: facilityName(t.facility) ?? '',
      })
    }
    return out
  }, [allMaintenances, toolById, facilityName])

  const columns = useMemo(
    () => [
      col<GlobalToolMaintenance>({
        key: 'herramienta',
        label: 'Herramienta / ID',
        filter: 'list',
        value: (r) => r.toolName,
        tabs: [
          { key: 'nombre', label: 'Herramienta', value: (r) => r.toolName },
          { key: 'id', label: 'ID', value: (r) => r.toolCode },
        ],
      }),
      col<GlobalToolMaintenance>({
        key: 'fecha',
        label: 'Fecha',
        filter: 'date',
        maxDate: TODAY,
        value: (r) => r.date,
      }),
      col<GlobalToolMaintenance>({
        key: 'costo',
        label: 'Costo',
        filter: 'number',
        format: 'money',
        value: (r) => r.cost,
      }),
      col<GlobalToolMaintenance>({
        key: 'sede',
        label: 'Sede',
        filter: 'list',
        value: (r) => r.sede,
      }),
      col<GlobalToolMaintenance>({
        key: 'usuario',
        label: 'Responsable',
        filter: 'list',
        value: (r) => r.createdByName ?? '',
      }),
      col<GlobalToolMaintenance>({
        key: 'created_at',
        label: 'Fecha creación',
        filter: 'date',
        value: (m) => m.createdAt,
      }),
      notesCol<GlobalToolMaintenance>('notas', (m) => m.notes),
      plainCol<GlobalToolMaintenance>('acciones', 'Acciones', 'right'),
    ],
    [],
  )

  const table = useTableControls(scopedRows, columns)
  const { filters: colFilters, sortKey, sortDir, rows: filtered } = table
  const pager = usePagination(filtered, [colFilters, sortKey, sortDir])
  const paginated = pager.rows

  const exportMaintenancesCsv = useCallback(() => {
    const headers = [
      'ID herramienta',
      'Herramienta',
      'Fecha',
      'Costo',
      'Sede',
      'Responsable',
      'Notas',
    ]
    const content = [
      headers,
      ...filtered.map((m) => [
        m.toolCode,
        m.toolName,
        m.date,
        m.cost,
        m.sede,
        m.createdByName ?? '',
        m.notes,
      ]),
    ]
      .map((line) => line.map(csvEscape).join(','))
      .join('\n')
    triggerDownload(
      `mantenimientos_herramientas_${new Date().toISOString().slice(0, 10)}.csv`,
      '\uFEFF' + content,
    )
  }, [filtered])

  useEffect(() => {
    onStateChange({
      hasFilter: table.isDirty,
      clear: table.reset,
      exportCsv: exportMaintenancesCsv,
      exportDisabled: filtered.length === 0,
      exportRowCount: filtered.length,
    })
    return () => onStateChange(null)
  }, [table.isDirty, table.reset, exportMaintenancesCsv, filtered.length, onStateChange])

  const handleDelete = (m: GlobalToolMaintenance) =>
    guard(async () => {
      try {
        await remove(m.id, m.tool)
        showToast(`Mantenimiento del ${fmtDate(m.date)} eliminado`)
      } catch (e) {
        showToast(e instanceof Error ? e.message : String(e), 'error')
      }
    })

  if (loading) return <TableSkeleton rows={5} label="Cargando mantenimientos…" />

  return (
    <div className="flex flex-col max-lg:gap-3">
      <div className="lg:px-4 lg:pt-4 lg:pb-3">
        <HistoryNotice
          shown={filtered.length}
          total={scopedRows.length}
          noun={['mantenimiento', 'mantenimientos']}
        >
          Registro de todos los mantenimientos realizados a tus herramientas, con su fecha, costo y
          responsable.
        </HistoryNotice>
      </div>

      {scopedRows.length === 0 ? (
        <EmptyState
          icon="history"
          title="Sin mantenimientos registrados"
          description="Abre una herramienta y registra su mantenimiento para verlo aquí."
        />
      ) : (
        <>
          {/* Mobile cards */}
          <div className="flex flex-col gap-2 lg:hidden">
            {filtered.length === 0 ? (
              <EmptyState icon="history" title="Sin mantenimientos que coincidan" filtered />
            ) : (
              paginated.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-1.5 rounded-xl border border-border bg-white p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ToolTypeIcon
                        name={m.toolName}
                        size={36}
                        className="size-9 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenTool(m.toolObj)}
                          className="inline-flex cursor-pointer items-center gap-0 truncate text-left text-base font-semibold text-foreground"
                        >
                          {m.toolName}
                          <DirtyIndicator isDirty={m.pending} />
                        </button>
                        <p className="truncate text-xs text-muted-foreground">
                          {[m.toolCode, m.sede].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-base font-bold tabular-nums text-foreground">
                      {fmtCOP(m.cost)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums font-medium text-foreground">
                      {fmtDate(m.date)}
                    </span>
                    {m.createdByName && <span>· {m.createdByName}</span>}
                  </div>
                  {m.notes && <p className="text-xs text-foreground/80 break-words">{m.notes}</p>}
                  {canDelete && (
                    <div className="mt-1.5 flex gap-1.5 border-t border-muted pt-2.5">
                      <DeleteButton
                        size="sm"
                        className="max-md:min-h-10 flex-1"
                        aria-label={`Eliminar mantenimiento de ${m.toolName} del ${fmtDate(m.date)}`}
                        onClick={() => handleDelete(m)}
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Desktop table */}
          <DataTable
            className="hidden lg:block"
            isEmpty={filtered.length === 0}
            emptyState={<EmptyState icon="search-x" title="Sin resultados" filtered />}
          >
            <DataHead>
              <ColumnHeads
                columns={columns}
                controls={table}
                skip={canDelete ? [] : ['acciones']}
              />
            </DataHead>
            <tbody>
              {paginated.map((m) => (
                <DataRow key={m.id}>
                  <td className={TD}>
                    <button
                      type="button"
                      onClick={() => onOpenTool(m.toolObj)}
                      className="inline-flex cursor-pointer items-center gap-0 font-medium text-foreground hover:text-primary"
                    >
                      {m.toolName}
                      <DirtyIndicator isDirty={m.pending} />
                    </button>
                    <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                      {m.toolCode}
                    </span>
                  </td>
                  <DateCell value={fmtDate(m.date)} className="text-foreground" />
                  <MoneyCell value={fmtCOP(m.cost)} tone="cost" />
                  <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>
                    {m.sede || '-'}
                  </td>
                  <td className={cn(TD, 'text-muted-foreground')}>{m.createdByName ?? '-'}</td>
                  <CreatedAtCell value={m.createdAt} />
                  <NoteCell note={m.notes || null} maxWidthClass="max-w-[320px]" />
                  {canDelete && (
                    <ActionsCell>
                      <RowActions
                        remove={{
                          label: `Eliminar mantenimiento de ${m.toolName} del ${fmtDate(m.date)}`,
                          title: 'Eliminar mantenimiento',
                          onClick: () => handleDelete(m),
                        }}
                      />
                    </ActionsCell>
                  )}
                </DataRow>
              ))}
            </tbody>
          </DataTable>

          {filtered.length > 0 && (
            <ListPanelFooter>
              <Pagination {...pager.props} />
            </ListPanelFooter>
          )}
        </>
      )}
    </div>
  )
}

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
  const [showExportConfirm, setShowExportConfirm] = useState(false)
  const [exportTarget, setExportTarget] = useState<'herramientas' | 'mantenimientos'>(
    'herramientas',
  )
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
    herramientas: data,
    loading,
    error: fetchError,
    create,
    update,
    remove,
    bulkDelete,
    refetch,
  } = useHerramientas()
  const [searchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState<'herramientas' | 'mantenimientos'>(
    tabParam === 'mantenimientos' ? 'mantenimientos' : 'herramientas',
  )
  const [maintenanceTabState, setMaintenanceTabState] = useState<MaintenanceTabState | null>(null)
  const onMaintenanceTabStateChange = useCallback((state: MaintenanceTabState | null) => {
    setMaintenanceTabState((current) =>
      current?.hasFilter === state?.hasFilter &&
      current?.clear === state?.clear &&
      current?.exportCsv === state?.exportCsv &&
      current?.exportDisabled === state?.exportDisabled &&
      current?.exportRowCount === state?.exportRowCount
        ? current
        : state,
    )
  }, [])
  useEffect(() => {
    if (tabParam === 'herramientas' || tabParam === 'mantenimientos') setActiveTab(tabParam)
  }, [tabParam])
  const newTool = () => guard(() => setModal({ kind: 'new' }))
  // Mantenimientos is a log: the header actions belong to the tools inventory.
  const tabActions = useTabActions(activeTab, {
    herramientas: {
      label: 'Agregar herramienta',
      icon: 'wrench',
      onCreate: canWrite ? newTool : undefined,
    },
  })
  const [query, setQuery] = useInitialSearch()
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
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

  const clearAll = () => {
    table.reset()
    setQuery('')
  }

  const columns = useMemo(
    () =>
      orderByFieldKeys(
        [
          col<Herramienta>({ key: 'id', label: 'ID', filter: 'list', value: (r) => r.id }),
          col<Herramienta>({
            key: 'nombre',
            label: 'Nombre',
            filter: 'list',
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
          col<Herramienta>({
            key: 'created_at',
            label: 'Fecha creación',
            filter: 'date',
            value: (r) => r.createdAt ?? '',
          }),
          notesCol<Herramienta>('notas', (r) => r.notas),
          plainCol<Herramienta>('acciones', 'Acciones', 'right'),
        ],
        TOOL_FIELD_ORDER,
        (c) => c.key,
      ),
    [facilities],
  )
  const searched = useMemo(() => {
    const text = columnSearchText(columns)
    return searchRows(data, query, (r) => [...text(r), r.notas])
  }, [data, query, columns])
  const table = useTableControls(searched, columns, {}, { key: 'nombre', dir: 'asc' })
  const { filters: colFilters, setFilter: setColFilter, sortKey, sortDir, rows: filtered } = table
  const pager = usePagination(filtered, [query, table.filters, sortKey, sortDir, facilityId])
  const paginated = pager.rows
  useEffect(() => {
    setSelectedIds(new Set())
  }, [query, table.filters, facilityId])

  const hasFilter = !!(query || table.isDirty)

  const allPageUuids = paginated.map((r) => r._uuid)
  const allSelectedOnPage =
    allPageUuids.length > 0 && allPageUuids.every((uuid) => selectedIds.has(uuid))
  const someSelectedOnPage = allPageUuids.some((uuid) => selectedIds.has(uuid))
  const headerIndeterminate = someSelectedOnPage && !allSelectedOnPage

  useEffect(() => {
    if (headerCheckRef.current) headerCheckRef.current.indeterminate = headerIndeterminate
  }, [headerIndeterminate])

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      allPageUuids.forEach((uuid) => (allSelectedOnPage ? next.delete(uuid) : next.add(uuid)))
      return next
    })
  }

  const toggleSelect = (uuid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(uuid)) next.delete(uuid)
      else next.add(uuid)
      return next
    })
  }

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds]
    setBulkDeleting(true)
    try {
      await bulkDelete(ids)
      setSelectedIds(new Set())
      finishModal()
      showToast(
        `${ids.length} ${ids.length === 1 ? 'herramienta eliminada' : 'herramientas eliminadas'}`,
      )
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Error al eliminar', 'error')
    } finally {
      setBulkDeleting(false)
    }
  }

  // Stable: the Mantenimientos tab derives its rows from it and reports them back up,
  // so a new function every render would loop.
  const facilityName = useCallback(
    (id?: string | null) => (id ? (facilities.find((f) => f.id === id)?.name ?? null) : null),
    [facilities],
  )

  if (loading) return <PageSkeleton label="Cargando herramientas…" />
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const countOf = (c: Condicion) => data.filter((r) => r.condicion === c).length

  const activeCondicion = (colFilters.condicion as string[] | undefined) ?? []
  const toggleCondicion = (c: Condicion) =>
    setColFilter(
      'condicion',
      activeCondicion.includes(c)
        ? activeCondicion.filter((x) => x !== c)
        : [...activeCondicion, c],
    )

  const staleTools = filtered.filter(
    (r) => r.ultimoMantenimiento && (daysSince(r.ultimoMantenimiento) ?? 0) > STALE_DAYS,
  )
  const totalValue = filtered.reduce((sum, r) => sum + (r.purchase_cost ?? 0), 0)
  const totalMaintenance = filtered.reduce((sum, r) => sum + (r.maintenance_cost ?? 0), 0)
  const outOfUse = countOf('En mantenimiento') + countOf('Fuera de servicio')
  const sumCost = (rows: Herramienta[], c: Condicion) =>
    rows.filter((r) => r.condicion === c).reduce((sum, r) => sum + (r.purchase_cost ?? 0), 0)
  const filteredValueOf = (c: Condicion) => sumCost(filtered, c)
  const toolRows = (rows: Herramienta[], amount: (tool: Herramienta) => number) =>
    rows.slice(0, 6).map((tool) => ({
      label: tool.nombre,
      value: `Compra ${fmtCOP(amount(tool))} · mant. ${fmtCOP(tool.maintenance_cost ?? 0)}`,
    }))

  const doExport = async () => {
    setExportBusy(true)
    try {
      if (exportTarget === 'mantenimientos') {
        maintenanceTabState?.exportCsv()
        const rowCount = maintenanceTabState?.exportRowCount ?? 0
        showToast(
          `${rowCount} ${rowCount === 1 ? 'mantenimiento exportado' : 'mantenimientos exportados'} a CSV`,
        )
        logCsvActivity('exportacion', 'herramientas', rowCount)
        if (exportApprovalId) consumeExportApproval(exportApprovalId)
        setShowExportConfirm(false)
        return
      }
      triggerDownload(
        `herramientas_${new Date().toISOString().slice(0, 10)}.csv`,
        toCSV(filtered, (id) => facilityName(id) ?? ''),
      )
      showToast(
        `${filtered.length} ${filtered.length === 1 ? 'herramienta exportada' : 'herramientas exportadas'} a CSV`,
      )
      logCsvActivity('exportacion', 'herramientas', filtered.length)
      if (exportApprovalId) consumeExportApproval(exportApprovalId)
      setShowExportConfirm(false)
    } finally {
      setExportBusy(false)
    }
  }

  const onExportClick = async (target: 'herramientas' | 'mantenimientos' = 'herramientas') => {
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
    setExportTarget(target)
    // The server decides who needs approval: a Profesional or Enterprise
    // admin is approved on the spot (`checkExportApproval`).
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('herramientas')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    setExportApprovalId(id)
    setShowExportConfirm(true)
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
        subtitle="El equipo agrícola de tu finca con su condición, sede y costo de compra. Abre una herramienta para registrar cada mantenimiento con su fecha y costo."
      />

      <SummaryCards
        columns={3}
        tiles={[
          { value: data.length, label: 'Herramientas' },
          { value: outOfUse, label: 'Sin uso', tone: 'error' },
          { value: staleTools.length, label: 'Sin mant.', tone: 'warning' },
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
                empty={<KpiEmpty>Ninguna herramienta registrada</KpiEmpty>}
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
                      title={`Herramientas: ${c}`}
                      rows={toolRows(
                        data.filter((tool) => tool.condicion === c),
                        (tool) => tool.purchase_cost ?? 0,
                      )}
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
                empty={<KpiEmpty>Ninguna herramienta con costo de compra registrado</KpiEmpty>}
                note="Suma el costo de compra de las herramientas que muestra la lista, con sus filtros."
                items={CONDICIONES.map((c) => ({
                  key: c,
                  label: c,
                  count: fmtCOP(filteredValueOf(c)),
                  value: filteredValueOf(c),
                  barClass: CONDICION_META[c].bar,
                  chipClass: CONDICION_META[c].chip,
                  icon: <Icon name={CONDICION_META[c].icon} size={15} />,
                  tooltip: (
                    <ChartTooltip
                      title={`Valor del equipo: ${c}`}
                      rows={toolRows(
                        filtered.filter(
                          (tool) => tool.condicion === c && (tool.purchase_cost ?? 0) > 0,
                        ),
                        (tool) => tool.purchase_cost ?? 0,
                      )}
                    />
                  ),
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
                label="Herramientas con mantenimiento vencido"
                open={open}
                empty={<KpiEmpty>Ningún mantenimiento vencido</KpiEmpty>}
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

      <ListPanel
        actions={
          <ModuleActions
            {...tabActions}
            persistClearFilters
            persistExport
            selectedCount={activeTab === 'herramientas' ? selectedIds.size : 0}
            onDeleteSelected={
              activeTab === 'herramientas' && canDelete
                ? () => setModal({ kind: 'bulk-delete' })
                : undefined
            }
            itemLabel={['herramienta', 'herramientas']}
            onClearFilters={activeTab === 'mantenimientos' ? maintenanceTabState?.clear : clearAll}
            hasActiveFilter={
              activeTab === 'mantenimientos' ? maintenanceTabState?.hasFilter : hasFilter
            }
            onImport={
              canImport && canImportCsv
                ? () => guard(() => setModal({ kind: 'import' }))
                : undefined
            }
            onExport={
              canExportCsv
                ? activeTab === 'mantenimientos'
                  ? () => onExportClick('mantenimientos')
                  : () => onExportClick('herramientas')
                : undefined
            }
            exportDisabled={
              activeTab === 'mantenimientos'
                ? (maintenanceTabState?.exportDisabled ?? true)
                : filtered.length === 0 || exportBusy
            }
          />
        }
        toolbar={
          <ListPanelHeader centered>
            <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
              {activeTab === 'herramientas' && (
                <SearchField
                  variant="toolbar"
                  placeholder="Buscar herramienta, condición o notas…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
              {activeTab === 'herramientas' && selectedIds.size > 0 && (
                <Badge tone="info" dot={false}>
                  {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
                </Badge>
              )}
            </div>

            <Segmented
              ariaLabel="Sección de herramientas"
              value={activeTab}
              onValueChange={(nv) => setActiveTab(nv as 'herramientas' | 'mantenimientos')}
              className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
            >
              <Segment value="herramientas">
                <Icon name="wrench" size={15} /> Herramientas
              </Segment>
              <Segment value="mantenimientos">
                <Icon name="history" size={15} /> Mantenimientos
              </Segment>
            </Segmented>

            <div className="hidden lg:flex flex-wrap justify-end gap-1.5">
              {activeTab === 'herramientas' && (
                <ChipGroup
                  all={{
                    active: activeCondicion.length === 0,
                    count: data.length,
                    onClick: () => setColFilter('condicion', null),
                  }}
                >
                  {CONDICIONES.map((c) => (
                    <Chip
                      key={c}
                      active={activeCondicion.includes(c)}
                      count={countOf(c)}
                      className="shrink-0 max-md:h-9"
                      onClick={() => toggleCondicion(c)}
                    >
                      {c}
                    </Chip>
                  ))}
                </ChipGroup>
              )}
            </div>
          </ListPanelHeader>
        }
        footer={
          activeTab === 'herramientas' && filtered.length > 0 && <Pagination {...pager.props} />
        }
      >
        {activeTab === 'herramientas' && (
          <MobileListFilters
            columns={columns}
            controls={table}
            filters={['condicion']}
            sorts={['nombre', 'ultimoMantenimiento']}
          />
        )}

        {activeTab === 'mantenimientos' && (
          <div key="mantenimientos" className="animate-tc-fade-up flex flex-col">
            <MantenimientosTab
              tools={data}
              facilityName={facilityName}
              canDelete={canDelete}
              guard={guard}
              onOpenTool={(tool) => setModal({ kind: 'detail', row: tool })}
              onStateChange={onMaintenanceTabStateChange}
            />
          </div>
        )}

        {activeTab === 'herramientas' && (
          <div key="herramientas" className="animate-tc-fade-up flex min-h-0 flex-1 flex-col">
            {filtered.length === 0 && emptyState}

            {/* Mobile card list */}
            {filtered.length > 0 && (
              <div className="flex flex-col gap-2 lg:hidden">
                {paginated.map((r) => (
                  <div
                    key={r._uuid}
                    {...lockedRowProps(rowLock(r))}
                    className={cn(
                      'rounded-xl border border-border bg-white p-3.5',
                      r.condicion === 'Fuera de servicio' &&
                        'border-destructive-300 bg-destructive-100/30',
                      rowLock(r) && LOCKED_ROW_CLASS,
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <ToolTypeIcon name={r.nombre} size={40} className="size-11 rounded-xl" />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setModal({ kind: 'detail', row: r })}
                            className="inline-flex cursor-pointer items-center gap-0 truncate text-left text-base font-semibold text-foreground"
                          >
                            {r.nombre}
                            <DirtyIndicator isDirty={r._dirty} />
                          </button>
                          <p className="truncate text-xs text-muted-foreground">
                            {[r.id, facilityName(r.facility)].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-base font-bold tabular-nums text-foreground">
                        {fmtCOP(r.purchase_cost)}
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <CondicionBadge value={r.condicion} />
                      <MaintenanceDate iso={r.ultimoMantenimiento} inline />
                    </div>
                    {hasActions && (
                      <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                        {canWrite && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="max-md:min-h-10 flex-1"
                            iconLeft={<Icon name="pencil" size={13} />}
                            onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                          >
                            Editar
                          </Button>
                        )}
                        {canDelete && (
                          <DeleteButton
                            size="sm"
                            className="max-md:min-h-10 flex-1"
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
            <DataTable
              className="hidden lg:block"
              isEmpty={filtered.length === 0}
              emptyState={null}
            >
              <DataHead>
                {canDelete && (
                  <SelectAllTh
                    checkRef={headerCheckRef}
                    checked={allSelectedOnPage}
                    onChange={toggleSelectAll}
                  />
                )}
                <ColumnHeads
                  columns={columns}
                  controls={table}
                  skip={hasActions ? [] : ['acciones']}
                />
              </DataHead>
              <tbody>
                {paginated.map((r) => (
                  <DataRow
                    key={r._uuid}
                    selected={selectedIds.has(r._uuid)}
                    lock={rowLock(r)}
                    className={cn(
                      r.condicion === 'Fuera de servicio' &&
                        'bg-destructive-100/30 hover:bg-destructive-100/60',
                    )}
                  >
                    {canDelete && (
                      <SelectCell
                        label={r.nombre}
                        checked={selectedIds.has(r._uuid)}
                        onChange={() => toggleSelect(r._uuid)}
                      />
                    )}
                    <IdCell>{r.id}</IdCell>
                    <NameCell
                      icon={<ToolTypeIcon name={r.nombre} />}
                      name={r.nombre}
                      dirty={r._dirty}
                      onOpen={() => setModal({ kind: 'detail', row: r })}
                    />
                    <td className={TD}>
                      <CondicionBadge value={r.condicion} />
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap')}>
                      <MaintenanceDate iso={r.ultimoMantenimiento} />
                    </td>
                    <MoneyCell value={fmtCOP(r.purchase_cost)} tone="cost" />
                    <MoneyCell value={fmtCOP(r.maintenance_cost)} tone="cost" />
                    <td className={cn(TD, 'whitespace-nowrap text-muted-foreground')}>
                      {facilityName(r.facility) ?? '-'}
                    </td>
                    <CreatedAtCell value={r.createdAt} />
                    <NoteCell note={r.notas || null} maxWidthClass="max-w-[320px]" />
                    {hasActions && (
                      <ActionsCell>
                        <RowActions
                          edit={
                            canWrite
                              ? {
                                  label: `Editar ${r.nombre}`,
                                  title: 'Editar',
                                  onClick: () => guard(() => setModal({ kind: 'edit', row: r })),
                                }
                              : undefined
                          }
                          remove={
                            canDelete
                              ? {
                                  label: `Eliminar ${r.nombre}`,
                                  title: 'Eliminar',
                                  onClick: () => guard(() => setModal({ kind: 'delete', row: r })),
                                }
                              : undefined
                          }
                        />
                      </ActionsCell>
                    )}
                  </DataRow>
                ))}
              </tbody>
            </DataTable>
          </div>
        )}
      </ListPanel>

      {/* Modals */}
      {modal?.kind === 'detail' && (
        <ToolDetailModal
          tool={data.find((h) => h._uuid === modal.row._uuid) ?? modal.row}
          facilityName={facilityName(modal.row.facility)}
          onClose={() => setModal(null)}
          onEdit={
            canWrite ? () => guard(() => setModal({ kind: 'edit', row: modal.row })) : undefined
          }
          onDelete={
            canDelete ? () => guard(() => setModal({ kind: 'delete', row: modal.row })) : undefined
          }
          canWrite={canWrite}
          canDelete={canDelete}
          guard={guard}
        />
      )}
      {modal?.kind === 'import' && (
        <ModalOverlay flush onClose={() => setModal(null)}>
          <HerramientasImportModal
            existingIds={takenCodes}
            facilities={facilities}
            onCancel={() => setModal(null)}
            onImport={importRows}
          />
        </ModalOverlay>
      )}
      {modal?.kind === 'new' && (
        <ModalOverlay flush onClose={() => setModal(null)}>
          <HerramientaForm
            title="Nueva herramienta"
            sub="Completa los datos de la herramienta a registrar."
            takenCodes={takenCodes}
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
        </ModalOverlay>
      )}
      {modal?.kind === 'edit' && (
        <ModalOverlay flush onClose={() => setModal(null)}>
          <HerramientaForm
            title={`Editar ${modal.row.nombre}`}
            sub="Modifica los campos y guarda los cambios."
            initial={modal.row}
            takenCodes={takenCodes}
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
        </ModalOverlay>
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
          guidance={TOOL_DELETE_GUIDANCE}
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

      {modal?.kind === 'bulk-delete' && (
        <DeleteConfirmModal
          title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'herramienta' : 'herramientas'}`}
          question={
            <>
              ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
              {selectedIds.size === 1 ? 'herramienta' : 'herramientas'} del registro?
            </>
          }
          guidance={TOOL_DELETE_GUIDANCE}
          busy={bulkDeleting}
          onCancel={() => setModal(null)}
          onConfirm={confirmBulkDelete}
        />
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="herramientas"
          rowCount={
            exportTarget === 'mantenimientos'
              ? (maintenanceTabState?.exportRowCount ?? 0)
              : filtered.length
          }
          onClose={() => setShowExportReq(false)}
        />
      )}
      {showExportConfirm && (
        <ExportConfirmModal
          module="herramientas"
          rowCount={
            exportTarget === 'mantenimientos'
              ? (maintenanceTabState?.exportRowCount ?? 0)
              : filtered.length
          }
          busy={exportBusy}
          onClose={() => setShowExportConfirm(false)}
          onConfirm={doExport}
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
