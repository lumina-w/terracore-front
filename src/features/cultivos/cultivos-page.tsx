import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { useInitialSearch } from '@/hooks/useInitialSearch'
import { ListPanel, ListPanelHeader } from '@/components/shared/ListPanel'
import { DeleteConfirmCard } from '@/components/molecules/delete-confirm-modal'
import { TableSkeleton } from '@/components/ui/skeleton'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import {
  FormFacility,
  FormField,
  FormModal,
  IdField,
  NotesField,
  NotesInput,
} from '@/components/molecules/form-modal'
import { CreatedAtField } from '@/components/molecules/created-at-field'
import { facilityFieldState } from '@/lib/facilityField'
import { orderByFieldKeys, orderFormFields } from '@/lib/fieldOrder'
import { type CropFieldKey } from '@/features/cultivos/cultivosCsv'
import { isMissing } from '@/lib/requiredFields'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { CropDetailModal } from '@/components/crops/CropDetailModal'
import { CropsSummaryCards } from '@/components/crops/CropsSummaryCards'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalOverlay, ModalShell } from '@/components/molecules/modal-shell'
import { PageHeader } from '@/components/molecules/page-header'
import { ModuleActions } from '@/components/molecules/module-actions'
import { useTabActions } from '@/hooks/useTabActions'
import { MobileListFilters } from '@/components/molecules/mobile-list-filters'
import { SearchField } from '@/components/molecules/search-field'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { CustomSelect, DatePickerInput, INPUT_MOBILE } from '@/components/shared/form-fields'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { Pagination } from '@/components/shared/Pagination'
import type { RangeFilter } from '@/components/shared/SortableTh'
import {
  ActionsCell,
  ColumnCells,
  CreatedAtCell,
  ColumnHeads,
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
  applyTableControls,
  col,
  notesCol,
  plainCol,
  useTableControls,
} from '@/components/shared/useTableControls'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { CropTypeIcon } from '@/components/ui/crop-type-icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CancelButton, DeleteButton, SaveButton } from '@/components/ui/action-buttons'
import { Chip, ChipGroup } from '@/components/ui/chip'
import { Segmented, Segment } from '@/components/molecules/segmented'
import { HistoryNotice } from '@/components/shared/HistoryNotice'
import { LocationField } from '@/components/shared/LocationField'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { NumberInput } from '@/components/ui/number-input'
import { useActiveFacility } from '@/context/facility-context'
import { useStampImportFacility } from '@/hooks/useWriteFacility'
import { useCultivos } from '@/hooks/useCultivos'
import { useTakenCodes } from '@/hooks/useTakenCodes'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { ApiError } from '@/lib/apiError'
import { triggerDownload } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { EXPORT_ROLE_BLOCKED_MSG } from '@/lib/plan'
import { cn } from '@/lib/utils'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { ExportConfirmModal } from '@/components/ExportConfirmModal'
import type { Facility } from '@/features/facilities/types'
import {
  CLOSED_CYCLE_OPTIONS,
  OPEN_CYCLE_LABEL,
  TYPE_OPTIONS,
  cycleLabel,
  nextCropCode,
  viewCrops,
} from '@/features/cultivos/cropView'
import { importCrops } from '@/features/cultivos/cultivosService'
import { cropsToCsv, lossesToCell, type CropImportRow } from '@/features/cultivos/cultivosCsv'
import { CultivosImportModal } from '@/features/cultivos/cultivosImport'
import {
  CloseCycleModal,
  CycleBadge,
  PartialLossModal,
  ReopenCycleModal,
} from '@/features/cultivos/cycleModals'
import {
  CLOSE_REASONS,
  CLOSE_REASON_LABEL,
  CROP_TYPES,
  CROP_TYPE_EXAMPLES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  LOSS_CAUSES,
  STATUS_BY_REASON,
  cropDisplayName,
  fmtHa,
  isCropClosed,
  LOSS_CAUSE_LABEL,
  lostArea,
  type CloseReason,
  type Crop,
  type CropDraft,
  type CropStatus,
  type CropType,
  type LossCause,
  type PartialLoss,
} from '@/features/cultivos/types'
import { fmtCOP } from '@/features/animales/format'
import { useToast } from '@/hooks/useToast'
import { useCsvImport } from '@/hooks/useCsvImport'
import { useModalHistory } from '@/hooks/useModalHistory'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Crop }
  | { kind: 'delete'; row: Crop }
  | { kind: 'import' }
  | { kind: 'detail'; row: Crop }
  | { kind: 'bulk-delete' }
  | { kind: 'close'; row: Crop }
  | { kind: 'reopen'; row: Crop }
  | { kind: 'loss'; row: Crop }

const TODAY = todayInBogota()
const NOTE_MAX = 2000
const CLOSED_ONLY_COLS = ['code_name', 'close_reason', 'closed_at', 'loss_cause', 'close_note']

const OPEN_ONLY_COLS = ['code', 'name']

type CropTableColKey = CropFieldKey | 'code_name'

const OPEN_TABLE_ORDER: readonly CropTableColKey[] = [
  'code',
  'name',
  'type',
  'variety',
  'planting_date',
  'area',
  'partial_losses',
  'planting_cost',
  'maintenance_cost',
  'location',
  'sede',
  'note',
  'created_at',
  'acciones',
]

const CLOSED_TABLE_ORDER: readonly CropTableColKey[] = [
  'code_name',
  'close_reason',
  'closed_at',
  'loss_cause',
  'close_note',
  'type',
  'variety',
  'planting_date',
  'area',
  'partial_losses',
  'planting_cost',
  'maintenance_cost',
  'location',
  'sede',
  'note',
  'created_at',
  'acciones',
]

function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

const cropName = (c: Pick<Crop, 'type' | 'name' | 'variety'>) =>
  `${cropDisplayName(c)}${c.variety ? ` · ${c.variety}` : ''}`

const toDraft = (c: Crop): CropDraft => ({
  code: c.code,
  type: c.type,
  name: c.name,
  variety: c.variety,
  area_hectares: c.area_hectares,
  planting_date: c.planting_date,
  planting_cost: c.planting_cost,
  maintenance_cost: c.maintenance_cost,
  location: c.location,
  facility: c.facility,
  status: c.status,
  close_reason: c.close_reason,
  closed_at: c.closed_at,
  loss_cause: c.loss_cause,
  close_note: c.close_note,
  partial_losses: c.partial_losses,
  note: c.note,
})

// ── CropForm ───────────────────────────────────────────────────────────────
type FormDraft = {
  code: string
  /** Empty until the user picks one: the ID prefix depends on it. */
  type: CropType | ''
  name: string
  variety: string
  area_hectares: string
  planting_date: string
  planting_cost: string
  maintenance_cost: string
  location: string
  note: string
  facility: string
  status: CropStatus
  close_reason: CloseReason | ''
  closed_at: string
  loss_cause: LossCause | ''
  close_note: string
  partial_losses: PartialLoss[]
}

interface CropFormProps {
  title: string
  sub: string
  initial?: Crop
  existingCrops?: Pick<Crop, 'code'>[]
  /** Locations already in use, offered as suggestions. */
  locations?: string[]
  facilities?: Pick<Facility, 'id' | 'name'>[]
  onCancel: () => void
  onSave: (draft: CropDraft) => Promise<void>
}

const CROP_FORM_ORDER: readonly CropFieldKey[] = [
  'code',
  'name',
  'type',
  'variety',
  'planting_date',
  'area',
  'partial_losses',
  'planting_cost',
  'maintenance_cost',
  'sede',
  'location',
  'close_reason',
  'closed_at',
  'loss_cause',
  'close_note',
  'created_at',
  'note',
]

function CropForm({
  title,
  sub,
  initial,
  existingCrops = [],
  locations: _locations = [],
  facilities = [],
  onCancel,
  onSave,
}: CropFormProps) {
  const facilityState = facilityFieldState(facilities, initial?.facility, !!initial)
  // Like the exit of an animal: the cycle is closed from its own action, so the form only
  // shows the closing of a crop that already has one.
  const showCloseFields = Boolean(initial && isCropClosed(initial))
  const [d, setD] = useState<FormDraft>(() =>
    initial
      ? {
          code: initial.code,
          type: initial.type,
          name: initial.name,
          variety: initial.variety,
          area_hectares: initial.area_hectares,
          planting_date: initial.planting_date,
          location: initial.location,
          note: initial.note,
          planting_cost: initial.planting_cost ?? '',
          maintenance_cost: initial.maintenance_cost ?? '',
          facility: initial.facility ?? '',
          status: initial.status ?? 'activo',
          close_reason: initial.close_reason ?? '',
          closed_at: initial.closed_at ?? '',
          loss_cause: initial.loss_cause ?? '',
          close_note: initial.close_note ?? '',
          partial_losses: initial.partial_losses ?? [],
        }
      : {
          code: nextCropCode(CROP_TYPE_PREFIX[CROP_TYPES[0]], existingCrops),
          type: CROP_TYPES[0],
          name: '',
          variety: '',
          area_hectares: '',
          planting_date: '',
          planting_cost: '',
          maintenance_cost: '',
          location: '',
          note: '',
          facility: facilityState.defaultId,
          status: 'activo',
          close_reason: '',
          closed_at: '',
          loss_cause: '',
          close_note: '',
          partial_losses: [],
        },
  )
  const initialRef = useRef(d)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof FormDraft>(k: K, v: FormDraft[K]) =>
    setD((prev) => ({ ...prev, [k]: v }))

  const setType = (type: CropType) =>
    setD((prev) => ({
      ...prev,
      type,
      code: initial ? prev.code : nextCropCode(CROP_TYPE_PREFIX[type], existingCrops),
    }))

  const isDirty = JSON.stringify(d) !== JSON.stringify(initialRef.current)
  const requiredFilled = !!(
    d.code.trim() &&
    d.type &&
    !isMissing(d.name, initialRef.current.name, !!initial) &&
    !isMissing(d.location, initialRef.current.location, !!initial) &&
    Number(d.area_hectares) > 0 &&
    d.planting_date &&
    !isMissing(d.variety, initialRef.current.variety, !!initial) &&
    // 0 is a valid cost: only an empty field is missing.
    !isMissing(d.planting_cost, initialRef.current.planting_cost, !!initial) &&
    !isMissing(d.maintenance_cost, initialRef.current.maintenance_cost, !!initial) &&
    (!d.close_reason ||
      (!!d.closed_at &&
        d.closed_at <= TODAY &&
        (!d.planting_date || d.closed_at >= d.planting_date) &&
        (d.close_reason !== 'perdida_total' || !!d.loss_cause) &&
        (d.close_reason !== 'otro' || !!d.close_note.trim())))
  )
  const valid = requiredFilled && (initial ? isDirty : true)

  const submit = async () => {
    if (!valid || busy || !d.type) return
    setBusy(true)
    try {
      await onSave({
        code: d.code.trim(),
        type: d.type,
        name: d.name.trim(),
        variety: d.variety.trim(),
        area_hectares: d.area_hectares.replace(/\.$/, ''),
        planting_date: d.planting_date,
        planting_cost: d.planting_cost.replace(/\.$/, ''),
        maintenance_cost: d.maintenance_cost.replace(/\.$/, ''),
        location: d.location.trim(),
        facility: d.facility || null,
        status: d.close_reason ? STATUS_BY_REASON[d.close_reason] : d.status,
        close_reason: d.close_reason || null,
        closed_at: d.close_reason ? d.closed_at : null,
        loss_cause: d.close_reason === 'perdida_total' ? d.loss_cause : '',
        close_note: d.close_reason ? d.close_note.trim() : '',
        partial_losses: d.partial_losses,
        note: d.note,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormModal
      icon={initial ? 'pencil' : 'sprout'}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      footer={
        <>
          <CancelButton onClick={onCancel} />
          <SaveButton disabled={!valid || busy} onClick={submit} />
        </>
      }
    >
      {orderFormFields<CropFieldKey>(CROP_FORM_ORDER, {
        code: (
          <IdField
            id="crop-code"
            className={INPUT_MOBILE}
            placeholder="Se asigna al elegir el tipo"
            value={d.code}
          />
        ),
        name: (
          <FormField id="crop-name" label="Nombre" required>
            <Input
              id="crop-name"
              className={INPUT_MOBILE}
              placeholder="Ej. Plátano"
              maxLength={100}
              value={d.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </FormField>
        ),
        type: (
          <FormField
            id="crop-type"
            label="Tipo"
            required
            hint={d.type ? `Ej.: ${CROP_TYPE_EXAMPLES[d.type]}` : undefined}
          >
            <CustomSelect
              id="crop-type"
              value={d.type ? CROP_TYPE_LABEL[d.type] : ''}
              options={CROP_TYPES.map((t) => CROP_TYPE_LABEL[t])}
              onChange={(v) => {
                const t = CROP_TYPES.find((x) => CROP_TYPE_LABEL[x] === v)
                if (t) setType(t)
              }}
              placeholder="Seleccionar tipo…"
            />
          </FormField>
        ),
        variety: (
          <FormField id="crop-variety" label="Variedad" required>
            <Input
              id="crop-variety"
              className={INPUT_MOBILE}
              placeholder="Ej. Hartón"
              maxLength={100}
              value={d.variety}
              onChange={(e) => set('variety', e.target.value)}
            />
          </FormField>
        ),
        planting_date: (
          <FormField id="crop-date" label="Fecha de siembra" required>
            <DatePickerInput
              id="crop-date"
              value={d.planting_date}
              onChange={(v) => set('planting_date', v)}
              max={initial?.closed_at ?? TODAY}
            />
          </FormField>
        ),
        area: (
          <FormField id="crop-area" label="Hectáreas" required>
            <NumberInput
              id="crop-area"
              className={INPUT_MOBILE}
              placeholder="2,5"
              suffix="ha"
              value={d.area_hectares}
              onValueChange={(v) => set('area_hectares', v)}
            />
          </FormField>
        ),
        planting_cost: (
          <FormField id="crop-planting-cost" label="Costo de siembra (COP)" required>
            <NumberInput
              id="crop-planting-cost"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="0 si no tuvo costo"
              value={d.planting_cost}
              onValueChange={(v) => set('planting_cost', v)}
            />
          </FormField>
        ),
        maintenance_cost: (
          <FormField
            id="crop-maintenance-cost"
            label="Costo de ciclo o mantenimiento (COP)"
            required
          >
            <NumberInput
              id="crop-maintenance-cost"
              className={INPUT_MOBILE}
              prefix="$"
              placeholder="0 si no tuvo costo"
              value={d.maintenance_cost}
              onValueChange={(v) => set('maintenance_cost', v)}
            />
          </FormField>
        ),
        location: (
          <LocationField
            id="crop-location"
            facility={d.facility || null}
            value={d.location}
            onChange={(v) => set('location', v.slice(0, 100))}
            required
          />
        ),
        sede: (
          <FormFacility
            id="crop-sede"
            facilities={facilities}
            state={facilityState}
            hadFacility={!!initial?.facility}
            value={d.facility}
            onChange={(v) => set('facility', v)}
          />
        ),
        close_reason: showCloseFields && (
          <FormField id="crop-close-reason" label="Motivo de cierre">
            <CustomSelect
              id="crop-close-reason"
              value={d.close_reason ? CLOSE_REASON_LABEL[d.close_reason] : 'En curso (abierto)'}
              options={['En curso (abierto)', ...CLOSE_REASONS.map((r) => CLOSE_REASON_LABEL[r])]}
              onChange={(v) => {
                const reason = CLOSE_REASONS.find((r) => CLOSE_REASON_LABEL[r] === v) ?? ''
                setD((prev) => ({
                  ...prev,
                  close_reason: reason,
                  status: reason ? STATUS_BY_REASON[reason] : 'activo',
                  closed_at: reason ? prev.closed_at : '',
                  loss_cause: reason === 'perdida_total' ? prev.loss_cause : '',
                  close_note: reason ? prev.close_note : '',
                }))
              }}
            />
          </FormField>
        ),
        closed_at: showCloseFields && (
          <FormField
            id="crop-closed-at"
            label="Fecha de cierre"
            required={!!d.close_reason}
            disabledTip={!d.close_reason ? 'Se habilita al elegir un motivo de cierre.' : undefined}
          >
            <DatePickerInput
              id="crop-closed-at"
              className={INPUT_MOBILE}
              value={d.closed_at}
              min={d.planting_date || undefined}
              max={TODAY}
              disabled={!d.close_reason}
              onChange={(v) => set('closed_at', v)}
            />
          </FormField>
        ),
        loss_cause: showCloseFields && (
          <FormField
            id="crop-loss-cause"
            label="Causa de pérdida"
            required={d.close_reason === 'perdida_total'}
            disabledTip={
              d.close_reason !== 'perdida_total'
                ? 'Se habilita cuando el motivo de cierre es «Pérdida total».'
                : undefined
            }
          >
            <CustomSelect
              id="crop-loss-cause"
              value={d.loss_cause ? LOSS_CAUSE_LABEL[d.loss_cause] : 'Sin causa'}
              options={['Sin causa', ...LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c])]}
              disabled={d.close_reason !== 'perdida_total'}
              onChange={(v) => {
                const cause = LOSS_CAUSES.find((c) => LOSS_CAUSE_LABEL[c] === v) ?? ''
                set('loss_cause', cause)
              }}
            />
          </FormField>
        ),
        close_note: showCloseFields && (
          <FormField
            id="crop-close-note"
            label="Nota de cierre"
            required={d.close_reason === 'otro'}
            disabledTip={!d.close_reason ? 'Se habilita al elegir un motivo de cierre.' : undefined}
          >
            <Input
              id="crop-close-note"
              className={INPUT_MOBILE}
              maxLength={500}
              placeholder="Detalle del cierre del ciclo…"
              disabled={!d.close_reason}
              value={d.close_note}
              onChange={(e) => set('close_note', e.target.value)}
            />
          </FormField>
        ),
        partial_losses: d.partial_losses.length > 0 && (
          <FormField id="crop-partial-losses" label="Pérdidas parciales">
            <Input
              id="crop-partial-losses"
              className={INPUT_MOBILE}
              readOnly
              value={
                d.partial_losses.length > 0
                  ? lossesToCell(d.partial_losses)
                  : 'Sin pérdidas parciales registradas'
              }
            />
          </FormField>
        ),
        note: (
          <NotesField
            id="crop-nota"
            maxLength={NOTE_MAX}
            placeholder="Observaciones sobre este cultivo…"
            value={d.note}
            onChange={(v) => set('note', v)}
          />
        ),
        created_at: (
          <CreatedAtField
            id="crop-created-at"
            className={INPUT_MOBILE}
            createdAt={initial?.created_at}
          />
        ),
      })}
    </FormModal>
  )
}

// ── CropCard: mobile view ─────────────────────────────────────────────────
function CropCard({
  r,
  facilityName,
  onEdit,
  onDelete,
  onDetail,
  onClose,
  onReopen,
  canWrite,
  canDelete,
}: {
  r: Crop
  facilityName: string | null
  onEdit: () => void
  onDelete: () => void
  onDetail: () => void
  onClose: () => void
  onReopen: () => void
  canWrite?: boolean
  canDelete?: boolean
}) {
  const hasActions = canWrite || canDelete
  return (
    <div className="bg-white border border-border rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={onDetail}
        className="w-full flex items-center gap-3 p-3 text-left cursor-pointer hover:bg-background transition-colors duration-[120ms]"
      >
        <CropTypeIcon
          type={r.type}
          label={CROP_TYPE_LABEL[r.type]}
          size={40}
          className="size-11 rounded-xl"
        />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-base font-semibold text-foreground truncate">{cropName(r)}</span>
            <CycleBadge crop={r} className="text-2xs" />
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{r.code}</span>
            <DirtyIndicator isDirty={r._dirty} /> · {fmtHa(Number(r.area_hectares))} ha
            {r.partial_losses.length > 0 && ` (${fmtHa(lostArea(r))} perdidas)`}
            {r.closed_at && ` · cerrado ${fmtDate(r.closed_at)}`}
          </span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
            <span>{CROP_TYPE_LABEL[r.type]}</span>
            {r.location && <span>{r.location}</span>}
            {facilityName && (
              <span className="inline-flex items-center gap-1">
                <Icon name="map-pin" size={12} />
                {facilityName}
              </span>
            )}
            {r.planting_date && <span>{fmtDate(r.planting_date)}</span>}
          </span>
        </span>
      </button>
      {hasActions && (
        <div className="flex gap-2 p-3 pt-0">
          {canWrite && (
            <Button
              variant="outline"
              iconLeft={<Icon name="pencil" size={14} />}
              className="flex-1"
              aria-label={`Editar ${r.code}`}
              onClick={onEdit}
            >
              Editar
            </Button>
          )}
          {canWrite && (
            <Button
              variant="outline"
              iconLeft={
                <Icon name={r.close_reason ? 'rotate-ccw' : 'flag-triangle-right'} size={14} />
              }
              className="flex-1"
              aria-label={`${r.close_reason ? 'Reabrir ciclo de' : 'Cerrar ciclo de'} ${r.code}`}
              onClick={r.close_reason ? onReopen : onClose}
            >
              {r.close_reason ? 'Reabrir ciclo' : 'Cerrar ciclo'}
            </Button>
          )}
          {canDelete && (
            <DeleteButton className="flex-1" aria-label={`Eliminar ${r.code}`} onClick={onDelete} />
          )}
        </div>
      )}
    </div>
  )
}

// ── CultivosContent ────────────────────────────────────────────────────────
function CultivosContent() {
  const { canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv, csvExportLocked } = useModuleAccess()
  const { facilities, facilityId } = useActiveFacility()
  const stampFacility = useStampImportFacility()
  const { isBlocked, isReadOnly, isExportBlocked } = useTrialGuard()
  const [blockModal, setBlockModal] = useState(false)
  const [pastDueModal, setPastDueModal] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [showExportConfirm, setShowExportConfirm] = useState(false)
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
    crops,
    loading,
    error: fetchError,
    refetch,
    create,
    update,
    closeCycle,
    reopenCycle,
    savePartialLosses,
    remove,
    bulkRemove,
  } = useCultivos()
  const takenCropCodes = useTakenCodes('crops')
  const [query, setQuery] = useInitialSearch()
  // The list shows the open cycles by default, and the closed ones in the second tab.
  const [cycleView, setCycleView] = useState<'open' | 'closed'>('open')
  const showClosed = cycleView === 'closed'
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [modal, setModalRaw, finishModal] = useModalHistory<ModalState>()
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteModal, setNoteModal] = useState<{ crop: Crop } | null>(null)
  const [editNoteText, setEditNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
  const showToast = useToast()
  const importRows = useCsvImport<CropImportRow>({
    module: 'cultivos',
    noun: { one: 'cultivo importado', many: 'cultivos importados' },
    // Rows with no facility of their own are born into the facility on screen.
    run: (rows) => importCrops(stampFacility(rows)),
    close: finishModal,
    refresh: refetch,
    places: (rows) =>
      stampFacility(rows).map((r) => ({ facility: r.facility, location: r.location })),
  })

  const facilityNameById = useMemo(
    () => new Map(facilities.map((f) => [f.id, f.name])),
    [facilities],
  )
  const facilityName = (id: string | null) => (id ? (facilityNameById.get(id) ?? null) : null)
  const locations = useMemo(
    () =>
      [...new Set(crops.map((c) => c.location).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [crops],
  )

  const closedCount = useMemo(() => crops.filter(isCropClosed).length, [crops])
  const searched = useMemo(
    () => viewCrops(crops, { query, filters: {}, sortKey: null, sortDir: 'asc' }),
    [crops, query],
  )
  const listed = useMemo(
    () => searched.filter((c) => isCropClosed(c) === (cycleView === 'closed')),
    [searched, cycleView],
  )
  const columns = useMemo(
    () =>
      orderByFieldKeys(
        [
          col<Crop>({
            key: 'code',
            label: 'Identificador único',
            filter: 'list',
            value: (c) => c.code,
          }),
          col<Crop>({
            key: 'name',
            label: 'Nombre del cultivo',
            filter: 'list',
            value: cropDisplayName,
          }),
          col<Crop>({
            key: 'code_name',
            label: 'Cultivo (nombre e identificador)',
            filter: 'list',
            value: cropDisplayName,
            tabs: [
              { key: 'name', label: 'Nombre', value: cropDisplayName },
              { key: 'code', label: 'ID', value: (c) => c.code },
            ],
          }),
          col<Crop>({
            key: 'type',
            label: 'Tipo de cultivo',
            filter: 'list',
            options: TYPE_OPTIONS,
            value: (c) => CROP_TYPE_LABEL[c.type],
          }),
          col<Crop>({ key: 'variety', label: 'Variedad', filter: 'list', value: (c) => c.variety }),
          col<Crop>({
            key: 'planting_date',
            label: 'Fecha de siembra',
            filter: 'date',
            maxDate: TODAY,
            value: (c) => c.planting_date,
          }),
          col<Crop>({
            key: 'area',
            label: 'Área sembrada',
            filter: 'number',
            format: 'area',
            rangeDecimals: 2,
            value: (c) => Number(c.area_hectares),
          }),
          col<Crop>({
            key: 'planting_cost',
            label: 'Costo de siembra',
            filter: 'number',
            format: 'money',
            value: (c) => (c.planting_cost == null ? null : Number(c.planting_cost)),
          }),
          col<Crop>({
            key: 'maintenance_cost',
            label: 'Costo de mantenimiento',
            filter: 'number',
            format: 'money',
            value: (c) => (c.maintenance_cost == null ? null : Number(c.maintenance_cost)),
          }),
          col<Crop>({
            key: 'location',
            label: 'Ubicación',
            filter: 'list',
            options: locations,
            value: (c) => c.location,
          }),
          col<Crop>({
            key: 'sede',
            label: 'Sede',
            filter: 'list',
            value: (c) => (c.facility ? (facilityNameById.get(c.facility) ?? '') : ''),
          }),
          col<Crop>({
            key: 'close_reason',
            label: 'Motivo de cierre',
            filter: 'list',
            options: [OPEN_CYCLE_LABEL, ...CLOSED_CYCLE_OPTIONS],
            value: cycleLabel,
          }),
          col<Crop>({
            key: 'closed_at',
            label: 'Fecha de cierre',
            filter: 'date',
            maxDate: TODAY,
            value: (c) => c.closed_at,
          }),
          col<Crop>({
            key: 'loss_cause',
            label: 'Causa de pérdida',
            filter: 'list',
            options: Object.values(LOSS_CAUSE_LABEL),
            value: (c) => (c.loss_cause ? LOSS_CAUSE_LABEL[c.loss_cause] : ''),
          }),
          notesCol<Crop>('close_note', (c) => c.close_note, 'Nota de cierre'),
          col<Crop>({
            key: 'partial_losses',
            label: 'Área perdida',
            filter: 'number',
            format: 'area',
            rangeDecimals: 2,
            value: (c) => (c.partial_losses.length ? lostArea(c) : null),
          }),
          notesCol<Crop>('note', (c) => c.note, 'Notas del cultivo'),
          col<Crop>({
            key: 'created_at',
            label: 'Fecha de creación',
            filter: 'date',
            value: (c) => c.created_at ?? '',
          }),
          plainCol<Crop>('acciones', 'Acciones', 'right'),
        ],
        showClosed ? CLOSED_TABLE_ORDER : OPEN_TABLE_ORDER,
        (c) => c.key,
      ),
    [locations, facilityNameById, showClosed],
  )
  const table = useTableControls(listed, columns)
  const { filters: colFilters, setFilter: setColFilter, sortKey, sortDir, rows: data } = table
  // The cards summarise both open and closed cycles under the same search and filters.
  const summarized = useMemo(
    () => applyTableControls(searched, columns, colFilters, sortKey, sortDir),
    [searched, columns, colFilters, sortKey, sortDir],
  )
  const total = data.length
  const hasActiveFilter = query.trim() !== '' || table.isDirty

  useEffect(() => {
    setPage(1)
    setSelectedIds(new Set())
  }, [query, colFilters, showClosed, facilityId])

  // A delete can leave the current page past the end.
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  useEffect(() => {
    if (page > lastPage) setPage(lastPage)
  }, [page, lastPage])

  const lockOf = useFacilityLock()
  const rowLock = (r: Crop) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  const clearAll = () => {
    table.reset()
    setQuery('')
  }

  const filterSummary = useMemo(() => {
    const parts: string[] = []
    if (query) parts.push(`"${query}"`)
    const fmtRange = (rf: RangeFilter, unit = '') =>
      rf.min && rf.max
        ? `${rf.min} – ${rf.max}${unit}`
        : rf.min
          ? `desde ${rf.min}${unit}`
          : `hasta ${rf.max}${unit}`
    for (const [col, val] of Object.entries(colFilters)) {
      if (!val || (Array.isArray(val) && !val.length)) continue
      if (col === 'type') parts.push(`Tipo: ${(val as string[]).join(', ')}`)
      else if (col === 'status' || col === 'close_reason')
        parts.push(`Motivo: ${(val as string[]).join(', ')}`)
      else if (col === 'code') parts.push(`ID: "${val as string}"`)
      else if (col === 'name')
        parts.push(`Nombre: ${Array.isArray(val) ? val.join(', ') : `"${val as string}"`}`)
      else if (col === 'location') parts.push(`Ubicación: ${(val as string[]).join(', ')}`)
      else if (col === 'sede') parts.push(`Sede: ${(val as string[]).join(', ')}`)
      else if (col === 'variety')
        parts.push(`Variedad: ${Array.isArray(val) ? val.join(', ') : `"${val as string}"`}`)
      else if (col === 'area') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Área: ${fmtRange(rf, ' ha')}`)
      } else if (col === 'planting_date') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Siembra: ${fmtRange(rf)}`)
      } else if (col === 'closed_at') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Cierre: ${fmtRange(rf)}`)
      }
    }
    return parts
  }, [query, colFilters])

  const displayData = data.slice((page - 1) * pageSize, page * pageSize)

  const allPageIds = displayData.map((r) => r.id)
  const allSelectedOnPage = allPageIds.length > 0 && allPageIds.every((id) => selectedIds.has(id))
  const someSelectedOnPage = allPageIds.some((id) => selectedIds.has(id))
  const headerIndeterminate = someSelectedOnPage && !allSelectedOnPage

  useEffect(() => {
    if (headerCheckRef.current) headerCheckRef.current.indeterminate = headerIndeterminate
  }, [headerIndeterminate])

  const toggleSelectAll = () => {
    if (selectedIds.size > 0) setSelectedIds(new Set())
    else setSelectedIds(new Set(displayData.map((r) => r.id)))
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds]
    setBulkDeleting(true)
    try {
      const { deleted, failed } = await bulkRemove(ids)
      if (failed.length === 0) {
        setSelectedIds(new Set())
        finishModal()
        showToast(`${ids.length} ${ids.length === 1 ? 'cultivo eliminado' : 'cultivos eliminados'}`)
        return
      }
      // Whatever went is no longer selected; what failed stays, so it can be retried.
      setSelectedIds(new Set(failed.map((f) => f.id)))
      const first = failed[0].error
      const reason = first instanceof Error ? first.message : String(first)
      showToast(
        deleted.length > 0
          ? `${deleted.length} eliminados, ${failed.length} no se pudieron eliminar: ${reason}`
          : reason,
        'error',
      )
      // A 403 does not change by asking again: close the confirmation instead of
      // leaving a button that can only fail the same way.
      if (first instanceof ApiError && first.status === 403) {
        setSelectedIds(new Set())
        finishModal()
      }
    } finally {
      setBulkDeleting(false)
    }
  }

  const openNoteEditor = (crop: Crop) => {
    setNoteModal({ crop })
    setEditNoteText(crop.note ?? '')
    setNoteError(null)
  }

  const saveNote = async () => {
    if (!noteModal) return
    setSavingNote(true)
    setNoteError(null)
    try {
      await update(noteModal.crop.id, { ...toDraft(noteModal.crop), note: editNoteText })
      setNoteModal(null)
      showToast(`Nota de ${noteModal.crop.code} guardada`)
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setSavingNote(false)
    }
  }

  const doExport = async () => {
    setExportBusy(true)
    try {
      triggerDownload(
        `cultivos_${new Date().toISOString().slice(0, 10)}.csv`,
        cropsToCsv(data, facilityNameById),
      )
      showToast(
        `${data.length} ${data.length === 1 ? 'cultivo exportado' : 'cultivos exportados'} a CSV`,
      )
      logCsvActivity('exportacion', 'cultivos', data.length)
      if (exportApprovalId) consumeExportApproval(exportApprovalId)
      setShowExportConfirm(false)
    } finally {
      setExportBusy(false)
    }
  }

  const onExportClick = async () => {
    // Not the write guard: an overdue or cancelled account still exports.
    if (isExportBlocked) {
      setBlockModal(true)
      return
    }
    if (!canExport) {
      showToast(EXPORT_ROLE_BLOCKED_MSG, 'error')
      return
    }
    // The server decides who needs approval: a Profesional or Enterprise
    // admin is approved on the spot (`checkExportApproval`).
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('cultivos')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    setExportApprovalId(id)
    setShowExportConfirm(true)
  }

  const tabActions = useTabActions(cycleView, {
    open: {
      label: 'Agregar cultivo',
      icon: 'sprout',
      onCreate: canWrite ? () => guard(() => setModal({ kind: 'new' })) : undefined,
    },
  })

  const pageHeader = (
    <PageHeader
      title="Cultivos y lotes sembrados"
      subtitle="Cada lote con su tipo, variedad, área, sede y fecha de siembra. Cuando termina el ciclo, ciérralo con su motivo y queda guardado en el historial."
    />
  )

  if (loading)
    return (
      <div className="p-4 md:p-6 lg:p-8 flex flex-col gap-4 lg:gap-6">
        {pageHeader}
        <CropsSummaryCards crops={[]} loading />
        <TableSkeleton label="Cargando cultivos…" />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const activeCropType = (colFilters.type as string[] | undefined) ?? []
  const activeCloseReason = (colFilters.close_reason as string[] | undefined) ?? []
  const toggleFilter = (col: 'type' | 'status' | 'close_reason', value: string) => {
    const cur = (colFilters[col] as string[] | undefined) ?? []
    setColFilter(col, cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value])
  }
  const switchList = (view: 'open' | 'closed') => {
    setCycleView(view)
    setSelectedIds(new Set())
    setColFilter('close_reason', [])
    if (view === 'open') {
      for (const k of CLOSED_ONLY_COLS) setColFilter(k, null)
    }
  }
  const skippedCols = [
    ...(hasActions ? [] : ['acciones']),
    ...(showClosed ? OPEN_ONLY_COLS : CLOSED_ONLY_COLS),
  ]
  const noneYet = !hasActiveFilter && listed.length === 0
  const emptyState = (
    <EmptyState
      icon={showClosed ? 'history' : 'sprout'}
      title={showClosed ? 'Sin ciclos cerrados' : 'Sin cultivos registrados'}
      description={
        noneYet
          ? showClosed
            ? 'Los cultivos cuyo ciclo cierres por cosecha final, pérdida total o renovación aparecerán aquí.'
            : 'Agrega tu primer cultivo o impórtalos desde una plantilla.'
          : filterSummary.length > 0
            ? filterSummary.join(' · ')
            : undefined
      }
      filtered={!noneYet}
    />
  )
  const isFormModal = modal?.kind === 'new' || modal?.kind === 'edit' || modal?.kind === 'import'

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6">
      {/* Filter popover backdrop */}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      {pageHeader}

      {/* ── Summary cards ───────────────────────────────────────────────── */}
      <CropsSummaryCards crops={summarized} loading={loading} />

      {/* ── Filters + list ──────────────────────────────────────────────── */}
      <ListPanel
        actions={
          <ModuleActions
            {...tabActions}
            persistClearFilters
            persistExport
            selectedCount={showClosed ? 0 : selectedIds.size}
            onDeleteSelected={
              !showClosed && canDelete
                ? () => guard(() => setModal({ kind: 'bulk-delete' }))
                : undefined
            }
            itemLabel={['cultivo', 'cultivos']}
            onClearFilters={clearAll}
            hasActiveFilter={hasActiveFilter}
            onImport={
              canImport && canImportCsv
                ? () => guard(() => setModal({ kind: 'import' }))
                : undefined
            }
            exportLocked={csvExportLocked}
            onExport={canExportCsv ? onExportClick : undefined}
            exportDisabled={total === 0 || exportBusy}
          />
        }
        toolbar={
          <ListPanelHeader centered>
            <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
              <SearchField
                placeholder="Buscar ID, nombre, variedad o ubicación…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                variant="toolbar"
              />
              {selectedIds.size > 0 && (
                <Badge tone="info" dot={false}>
                  {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
                </Badge>
              )}
            </div>

            <Segmented
              ariaLabel="Sección de cultivos"
              value={cycleView}
              onValueChange={(v) => switchList(v as 'open' | 'closed')}
              className="max-lg:w-full max-md:rounded-xl lg:justify-self-center"
            >
              <Segment value="open">
                <Icon name="sprout" size={15} /> En curso
              </Segment>
              <Segment value="closed">
                <Icon name="history" size={15} /> Ciclos cerrados
              </Segment>
            </Segmented>

            <div className="hidden lg:flex flex-wrap justify-end gap-1.5">
              {!showClosed && (
                <ChipGroup
                  label="Tipo de cultivo"
                  all={{
                    active: activeCropType.length === 0,
                    count: listed.length,
                    onClick: () => setColFilter('type', []),
                  }}
                >
                  {TYPE_OPTIONS.map((label) => (
                    <Chip
                      key={label}
                      active={activeCropType.includes(label)}
                      count={listed.filter((c) => CROP_TYPE_LABEL[c.type] === label).length}
                      className="shrink-0 max-md:h-9"
                      onClick={() => toggleFilter('type', label)}
                    >
                      {label}
                    </Chip>
                  ))}
                </ChipGroup>
              )}
              {showClosed && (
                <ChipGroup
                  label="Motivo de cierre"
                  all={{
                    active: activeCloseReason.length === 0,
                    count: closedCount,
                    onClick: () => setColFilter('close_reason', []),
                  }}
                >
                  {CLOSED_CYCLE_OPTIONS.map((label) => (
                    <Chip
                      key={label}
                      active={activeCloseReason.includes(label)}
                      count={
                        crops.filter(
                          (c) => c.close_reason && CLOSE_REASON_LABEL[c.close_reason] === label,
                        ).length
                      }
                      className="shrink-0 max-md:h-9"
                      onClick={() => toggleFilter('close_reason', label)}
                    >
                      {label}
                    </Chip>
                  ))}
                </ChipGroup>
              )}
            </div>
          </ListPanelHeader>
        }
        footer={
          total > 0 && (
            <Pagination
              total={total}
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
        {/* ── Mobile filters (< lg) ──────────────────────────────────────────── */}
        <MobileListFilters
          columns={columns}
          controls={table}
          filters={showClosed ? ['type', 'close_reason'] : ['type']}
          sorts={showClosed ? ['closed_at', 'code', 'area'] : ['code', 'area', 'planting_date']}
        />

        {showClosed && (
          <div className="lg:px-4 lg:pt-4 lg:pb-3">
            <HistoryNotice
              shown={total}
              total={closedCount}
              noun={['ciclo cerrado', 'ciclos cerrados']}
            >
              Cultivos cuyo ciclo terminó por cosecha final, pérdida total, renovación u otro
              motivo.
            </HistoryNotice>
          </div>
        )}

        {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
        {data.length === 0 && emptyState}
        {data.length > 0 && (
          <div className="lg:hidden flex flex-col gap-2">
            {displayData.map((r) => (
              <div
                key={r.id}
                {...lockedRowProps(rowLock(r))}
                className={cn(rowLock(r) && LOCKED_ROW_CLASS)}
              >
                <CropCard
                  r={r}
                  facilityName={facilityName(r.facility)}
                  onEdit={() => guard(() => setModal({ kind: 'edit', row: r }))}
                  onDelete={() => guard(() => setModal({ kind: 'delete', row: r }))}
                  onDetail={() => setModal({ kind: 'detail', row: r })}
                  onClose={() => guard(() => setModal({ kind: 'close', row: r }))}
                  onReopen={() => guard(() => setModal({ kind: 'reopen', row: r }))}
                  canWrite={canWrite}
                  canDelete={canDelete}
                />
              </div>
            ))}
          </div>
        )}

        {/* ── Desktop table (lg+) ── */}
        <DataTable className="hidden lg:block" isEmpty={data.length === 0} emptyState={null}>
          <DataHead>
            {canDelete && (
              <SelectAllTh
                checkRef={headerCheckRef}
                checked={allSelectedOnPage}
                onChange={toggleSelectAll}
              />
            )}
            <ColumnHeads columns={columns} controls={table} skip={skippedCols} />
          </DataHead>
          <tbody>
            {displayData.map((r) => (
              <DataRow key={r.id} selected={selectedIds.has(r.id)} lock={rowLock(r)}>
                {canDelete && (
                  <SelectCell
                    label={r.code}
                    checked={selectedIds.has(r.id)}
                    onChange={() => toggleSelect(r.id)}
                  />
                )}
                <ColumnCells<Crop, CropTableColKey>
                  columns={columns}
                  skip={skippedCols}
                  cells={{
                    code: (
                      <IdCell>
                        {r.code}
                        <DirtyIndicator isDirty={r._dirty} />
                      </IdCell>
                    ),
                    name: (
                      <NameCell
                        icon={<CropTypeIcon type={r.type} label={CROP_TYPE_LABEL[r.type]} />}
                        name={cropDisplayName(r)}
                        onOpen={() => setModal({ kind: 'detail', row: r })}
                      />
                    ),
                    code_name: (
                      <NameCell
                        icon={<CropTypeIcon type={r.type} label={CROP_TYPE_LABEL[r.type]} />}
                        name={cropDisplayName(r)}
                        code={r.code}
                        dirty={r._dirty}
                        onOpen={() => setModal({ kind: 'detail', row: r })}
                      />
                    ),
                    type: <td className={TD}>{CROP_TYPE_LABEL[r.type]}</td>,
                    variety: <td className={TD}>{r.variety || '-'}</td>,
                    planting_date: <DateCell value={fmtDate(r.planting_date)} />,
                    area: (
                      <td
                        className={cn(TD, 'text-right font-medium tabular-nums whitespace-nowrap')}
                      >
                        {fmtHa(Number(r.area_hectares))} ha
                        {(r.partial_losses ?? []).length > 0 && (
                          <span className="block text-2xs font-normal text-muted-foreground">
                            {fmtHa(lostArea(r))} ha perdidas
                          </span>
                        )}
                      </td>
                    ),
                    planting_cost: (
                      <MoneyCell
                        value={r.planting_cost == null ? '-' : fmtCOP(Number(r.planting_cost))}
                        tone="expense"
                      />
                    ),
                    maintenance_cost: (
                      <MoneyCell
                        value={
                          r.maintenance_cost == null ? '-' : fmtCOP(Number(r.maintenance_cost))
                        }
                        tone="expense"
                      />
                    ),
                    location: <td className={TD}>{r.location || '-'}</td>,
                    sede: <td className={TD}>{facilityName(r.facility) ?? '-'}</td>,
                    close_reason: (
                      <td className={TD}>
                        {r.close_reason ? CLOSE_REASON_LABEL[r.close_reason] : 'En curso'}
                      </td>
                    ),
                    closed_at: <DateCell value={fmtDate(r.closed_at ?? '')} />,
                    loss_cause: (
                      <td className={TD}>{r.loss_cause ? LOSS_CAUSE_LABEL[r.loss_cause] : '-'}</td>
                    ),
                    close_note: (
                      <NoteCell note={r.close_note || null} maxWidthClass="max-w-[200px]" />
                    ),
                    partial_losses: (
                      <td className={cn(TD, 'max-w-[220px] text-muted-foreground')}>
                        {r.partial_losses.length > 0 ? lossesToCell(r.partial_losses) : '-'}
                      </td>
                    ),
                    created_at: <CreatedAtCell value={r.created_at} />,
                    note: (
                      <NoteCell
                        note={r.note || null}
                        onEdit={() => guard(() => openNoteEditor(r))}
                        canWrite={canWrite}
                        maxWidthClass="max-w-[200px]"
                      />
                    ),
                    status: null,
                    acciones: (
                      <ActionsCell>
                        <RowActions
                          extra={
                            canWrite
                              ? [
                                  ...(!r.close_reason
                                    ? [
                                        {
                                          key: 'loss',
                                          icon: 'cloud-hail',
                                          variant: 'secondary' as const,
                                          label: `Registrar pérdida parcial de ${r.code}`,
                                          title: 'Registrar pérdida parcial',
                                          onClick: () =>
                                            guard(() => setModal({ kind: 'loss', row: r })),
                                        },
                                      ]
                                    : []),
                                  {
                                    key: 'cycle',
                                    icon: r.close_reason ? 'rotate-ccw' : 'flag-triangle-right',
                                    variant: 'primary' as const,
                                    label: `${r.close_reason ? 'Reabrir ciclo de' : 'Cerrar ciclo de'} ${r.code}`,
                                    title: r.close_reason ? 'Reabrir ciclo' : 'Cerrar ciclo',
                                    onClick: () =>
                                      guard(() =>
                                        setModal({
                                          kind: r.close_reason ? 'reopen' : 'close',
                                          row: r,
                                        }),
                                      ),
                                  },
                                ]
                              : []
                          }
                          edit={
                            canWrite
                              ? {
                                  label: `Editar ${r.code}`,
                                  title: isBlocked ? 'Compra un plan para continuar' : 'Editar',
                                  onClick: () => guard(() => setModal({ kind: 'edit', row: r })),
                                }
                              : undefined
                          }
                          remove={
                            canDelete
                              ? {
                                  label: `Eliminar ${r.code}`,
                                  title: isBlocked ? 'Compra un plan para continuar' : 'Eliminar',
                                  onClick: () => guard(() => setModal({ kind: 'delete', row: r })),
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
      </ListPanel>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal && modal.kind !== 'detail' && (
        <ModalOverlay flush={isFormModal} onClose={() => setModal(null)}>
          {modal.kind === 'import' && (
            <CultivosImportModal
              existingCodes={crops.map((c) => c.code)}
              facilities={facilities}
              onCancel={() => setModal(null)}
              onImport={importRows}
            />
          )}

          {(modal.kind === 'new' || modal.kind === 'edit') && (
            <CropForm
              title={modal.kind === 'new' ? 'Nuevo cultivo' : `Editar ${modal.row.code}`}
              sub={
                modal.kind === 'new'
                  ? 'Completa los datos del cultivo a registrar.'
                  : 'Modifica los campos y guarda los cambios.'
              }
              initial={modal.kind === 'edit' ? modal.row : undefined}
              existingCrops={
                modal.kind === 'new' ? takenCropCodes.map((code) => ({ code })) : undefined
              }
              locations={locations}
              facilities={facilities}
              onCancel={() => setModal(null)}
              onSave={async (draft) => {
                try {
                  if (modal.kind === 'new') {
                    await create(draft)
                    finishModal()
                    showToast(`Cultivo ${draft.code} agregado`)
                  } else {
                    await update(modal.row.id, draft)
                    finishModal()
                    showToast(`Cultivo ${draft.code} actualizado`)
                  }
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'delete' && (
            <DeleteConfirmCard
              title="Eliminar cultivo"
              question={
                <>
                  ¿Seguro que quieres eliminar <strong>{cropName(modal.row)}</strong> (
                  {modal.row.code}) del registro?
                </>
              }
              guidance="Úsalo solo si lo cargaste por error: también quita sus costos de siembra y mantenimiento del estado de resultados, y sus lotes de producción dejan de contar en su rentabilidad. Si el cultivo terminó, usa «Cerrar ciclo»."
              onCancel={() => setModal(null)}
              onConfirm={async () => {
                try {
                  await remove(modal.row.id)
                  finishModal()
                  showToast(`Cultivo ${modal.row.code} eliminado`)
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'close' && (
            <CloseCycleModal
              crop={modal.row}
              onCancel={() => setModal(null)}
              onConfirm={async (closure) => {
                try {
                  await closeCycle(modal.row.id, closure)
                  finishModal()
                  showToast(
                    `Ciclo de ${modal.row.code} cerrado: ${CLOSE_REASON_LABEL[closure.reason]}`,
                  )
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'reopen' && (
            <ReopenCycleModal
              crop={modal.row}
              onCancel={() => setModal(null)}
              onConfirm={async () => {
                try {
                  await reopenCycle(modal.row.id)
                  finishModal()
                  showToast(`Ciclo de ${modal.row.code} reabierto`)
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'loss' && (
            <PartialLossModal
              crop={modal.row}
              onCancel={() => setModal(null)}
              onConfirm={async (loss) => {
                try {
                  await savePartialLosses(modal.row.id, [...modal.row.partial_losses, loss])
                  finishModal()
                  showToast(
                    `Pérdida de ${fmtHa(Number(loss.area_hectares))} ha registrada en ${modal.row.code}`,
                  )
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'bulk-delete' && (
            <DeleteConfirmCard
              title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'cultivo' : 'cultivos'}`}
              question={
                <>
                  ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                  {selectedIds.size === 1 ? 'cultivo' : 'cultivos'} del registro?
                </>
              }
              guidance="Úsalo solo si los cargaste por error: también quita sus costos del estado de resultados. Si un cultivo terminó, usa «Cerrar ciclo»."
              busy={bulkDeleting}
              onCancel={() => setModal(null)}
              onConfirm={confirmBulkDelete}
            />
          )}
        </ModalOverlay>
      )}

      {modal?.kind === 'detail' && (
        <CropDetailModal
          crop={crops.find((c) => c.id === modal.row.id) ?? modal.row}
          facilityName={facilityName(modal.row.facility)}
          onClose={() => setModal(null)}
          onEdit={canWrite ? (row) => guard(() => setModal({ kind: 'edit', row })) : undefined}
          onDelete={canDelete ? (row) => guard(() => setModal({ kind: 'delete', row })) : undefined}
          onCloseCycle={
            canWrite ? (row) => guard(() => setModal({ kind: 'close', row })) : undefined
          }
          onReopenCycle={
            canWrite ? (row) => guard(() => setModal({ kind: 'reopen', row })) : undefined
          }
          onPartialLoss={
            canWrite ? (row) => guard(() => setModal({ kind: 'loss', row })) : undefined
          }
        />
      )}

      {noteModal && (
        <ModalOverlay onClose={() => setNoteModal(null)}>
          <ModalShell
            icon="sticky-note"
            size="sm"
            title="Notas"
            subtitle={`${noteModal.crop.code} · ${cropName(noteModal.crop)}`}
            onClose={() => setNoteModal(null)}
            footer={
              <>
                <CancelButton onClick={() => setNoteModal(null)} />
                <SaveButton disabled={savingNote} onClick={saveNote} loading={savingNote} />
              </>
            }
          >
            <div className="flex flex-col gap-2">
              <NotesInput
                autoFocus
                maxLength={NOTE_MAX}
                value={editNoteText}
                onChange={(e) => {
                  setEditNoteText(e.target.value)
                  setNoteError(null)
                }}
                rows={1}
                aria-label="Nota del cultivo"
                placeholder="Escribe una nota sobre este cultivo…"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {editNoteText.length}/{NOTE_MAX}
                </span>
                {noteError && (
                  <span className="flex items-center gap-1 text-xs font-medium text-destructive-900">
                    <Icon name="circle-alert" size={14} />
                    {noteError}
                  </span>
                )}
              </div>
            </div>
          </ModalShell>
        </ModalOverlay>
      )}

      {blockModal && <TrialBlockModal onClose={() => setBlockModal(false)} />}
      {pastDueModal && <PastDueModal onClose={() => setPastDueModal(false)} />}
      {showExportReq && (
        <ExportRequestModal
          module="cultivos"
          rowCount={total}
          onClose={() => setShowExportReq(false)}
        />
      )}
      {showExportConfirm && (
        <ExportConfirmModal
          module="cultivos"
          rowCount={data.length}
          busy={exportBusy}
          onClose={() => setShowExportConfirm(false)}
          onConfirm={doExport}
        />
      )}
    </div>
  )
}

// ── Export ─────────────────────────────────────────────────────────────────
export function CultivosPage() {
  return (
    <AppLayout activeNav="cultivos">
      <CultivosContent />
    </AppLayout>
  )
}
