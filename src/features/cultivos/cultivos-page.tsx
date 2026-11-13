import { DirtyIndicator } from '@/components/shared/DirtyIndicator'
import { lockedRowProps, LOCKED_ROW_CLASS } from '@/lib/facilityLock'
import { useFacilityLock, useLockedModalSetter } from '@/hooks/useFacilityLock'
import { FormGrid } from '@/components/molecules/form-grid'
import { isMissing } from '@/lib/requiredFields'
import { colMinWidth } from '@/lib/tableWidths'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { CropDetailModal } from '@/components/crops/CropDetailModal'
import { CropsSummaryCards } from '@/components/crops/CropsSummaryCards'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { EmptyState } from '@/components/molecules/empty-state'
import { ModalOverlay, ModalShell } from '@/components/molecules/modal-shell'
import { PageHeader } from '@/components/molecules/page-header'
import { SearchField } from '@/components/molecules/search-field'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { ExpandableNote } from '@/components/shared/ExpandableNote'
import { ExportButton } from '@/components/shared/ExportButton'
import { CustomSelect, DatePickerInput, INPUT_MOBILE } from '@/components/shared/form-fields'
import { ImportButton } from '@/components/shared/ImportButton'
import { PastDueModal } from '@/components/shared/PastDueModal'
import { Pagination } from '@/components/shared/Pagination'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { ThSortable, type ColFilterVal, type RangeFilter } from '@/components/shared/SortableTh'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { logCsvActivity, logCsvImport } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import type { Facility } from '@/features/facilities/types'
import {
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  hasActiveFilter as viewHasActiveFilter,
  nextCropCode,
  viewCrops,
} from './cropView'
import { importCrops } from './cultivosService'
import { CROP_CSV_SPECS, CSV_HEADERS, cropsToCsv, parseCropsCsv } from './cultivosCsv'
import {
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_STATUS_TONE,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  fmtHa,
  type Crop,
  type CropDraft,
  type CropStatus,
  type CropType,
} from './types'

type ModalState =
  | { kind: 'new' }
  | { kind: 'edit'; row: Crop }
  | { kind: 'delete'; row: Crop }
  | { kind: 'import' }
  | { kind: 'detail'; row: Crop }
  | { kind: 'bulk-delete' }

const TODAY = todayInBogota()
const NOTE_MAX = 2000
const TH_STATIC =
  'bg-background border-b border-border px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

const TEXTAREA_CLS =
  'w-full px-3 py-2.5 border border-border rounded-lg text-md text-foreground bg-white placeholder:text-placeholder transition-[border-color,box-shadow] duration-[120ms] focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring resize-none field-sizing-content min-h-10 max-md:rounded-xl max-md:px-3.5 max-md:text-base'

function fmtDate(iso: string) {
  if (!iso) return '-'
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : '-'
}

const cropName = (c: Pick<Crop, 'type' | 'variety'>) =>
  `${CROP_TYPE_LABEL[c.type]}${c.variety ? ` · ${c.variety}` : ''}`

const cropInitials = (c: Pick<Crop, 'type'>) => CROP_TYPE_LABEL[c.type].slice(0, 2).toUpperCase()

const toDraft = (c: Crop): CropDraft => ({
  code: c.code,
  type: c.type,
  variety: c.variety,
  area_hectares: c.area_hectares,
  planting_date: c.planting_date,
  planting_cost: c.planting_cost,
  maintenance_cost: c.maintenance_cost,
  status: c.status,
  facility: c.facility,
  note: c.note,
})

const statusFromLabel = (label: string): CropStatus =>
  CROP_STATUSES.find((s) => CROP_STATUS_LABEL[s] === label) ?? 'activo'

// ── CropForm ───────────────────────────────────────────────────────────────
type FormDraft = {
  code: string
  type: CropType
  variety: string
  area_hectares: string
  planting_date: string
  planting_cost: string
  maintenance_cost: string
  status: CropStatus
  note: string
  facility: string
}

interface CropFormProps {
  title: string
  sub: string
  initial?: Crop
  existingCrops?: Pick<Crop, 'code'>[]
  facilities?: Pick<Facility, 'id' | 'name'>[]
  onCancel: () => void
  onSave: (draft: CropDraft) => Promise<void>
}

function CropForm({
  title,
  sub,
  initial,
  existingCrops = [],
  facilities = [],
  onCancel,
  onSave,
}: CropFormProps) {
  const [d, setD] = useState<FormDraft>(() =>
    initial
      ? {
          ...initial,
          planting_cost: initial.planting_cost ?? '',
          maintenance_cost: initial.maintenance_cost ?? '',
          facility: initial.facility ?? '',
        }
      : {
          code: nextCropCode(CROP_TYPE_PREFIX.platano, existingCrops),
          type: 'platano',
          variety: '',
          area_hectares: '',
          planting_date: '',
          planting_cost: '',
          maintenance_cost: '',
          status: 'activo',
          note: '',
          facility: '',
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
    Number(d.area_hectares) > 0 &&
    d.planting_date &&
    d.status &&
    !isMissing(d.variety, initialRef.current.variety, !!initial) &&
    // 0 is a valid cost: only an empty field is missing.
    !isMissing(d.planting_cost, initialRef.current.planting_cost, !!initial) &&
    !isMissing(d.maintenance_cost, initialRef.current.maintenance_cost, !!initial)
  )
  const valid = requiredFilled && (initial ? isDirty : true)

  const field = (id: string, lbl: string, children: React.ReactNode, required = false) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} required={required} className="mb-0 max-md:text-sm">
        {lbl}
      </Label>
      {children}
    </div>
  )

  const NO_FACILITY = 'Sin sede'
  const facilityIdToName = new Map(facilities.map((f) => [f.id, f.name]))
  const facilityNameToId = new Map(facilities.map((f) => [f.name, f.id]))
  // A record that has a facility cannot go back to none (the server refuses it);
  // "Sin sede" stays only for a record from before the facility was mandatory.
  const facilityOptions = [
    ...(initial?.facility ? [] : [NO_FACILITY]),
    ...facilities.map((f) => f.name),
  ]

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true)
    try {
      await onSave({
        code: d.code.trim(),
        type: d.type,
        variety: d.variety.trim(),
        area_hectares: d.area_hectares.replace(/\.$/, ''),
        planting_date: d.planting_date,
        planting_cost: d.planting_cost.replace(/\.$/, ''),
        maintenance_cost: d.maintenance_cost.replace(/\.$/, ''),
        status: d.status,
        facility: d.facility || null,
        note: d.note,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell
      icon={initial ? 'pencil' : 'sprout'}
      title={title}
      subtitle={sub}
      onClose={onCancel}
      fullScreen
      footer={
        <>
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            iconLeft={<Icon name="save" size={16} />}
            disabled={!valid || busy}
            onClick={submit}
          >
            {initial ? 'Guardar cambios' : 'Guardar cultivo'}
          </Button>
        </>
      }
    >
      <FormGrid>
        {field(
          'crop-code',
          'Código',
          <Input
            id="crop-code"
            className={cn('font-mono', INPUT_MOBILE)}
            iconLeft={<Icon name="hash" size={16} />}
            value={d.code}
            readOnly
          />,
          true,
        )}
        {field(
          'crop-variety',
          'Variedad',
          <Input
            id="crop-variety"
            className={INPUT_MOBILE}
            placeholder="Ej. Hartón"
            maxLength={100}
            value={d.variety}
            onChange={(e) => set('variety', e.target.value)}
          />,
          true,
        )}
        <div className="md:col-span-2">
          {field(
            'crop-type',
            'Tipo',
            <div id="crop-type" className="flex flex-wrap gap-1.5" role="group">
              {CROP_TYPES.map((t) => (
                <Chip
                  key={t}
                  active={d.type === t}
                  className="h-9 px-3.5 max-md:h-10"
                  onClick={() => setType(t)}
                >
                  {d.type === t && <Icon name="check" size={14} />}
                  {CROP_TYPE_LABEL[t]}
                </Chip>
              ))}
            </div>,
            true,
          )}
        </div>
        {field(
          'crop-area',
          'Hectáreas',
          <NumberInput
            id="crop-area"
            className={INPUT_MOBILE}
            placeholder="2,5"
            suffix="ha"
            value={d.area_hectares}
            onValueChange={(v) => set('area_hectares', v)}
          />,
          true,
        )}
        {field(
          'crop-date',
          'Fecha de siembra',
          <DatePickerInput
            id="crop-date"
            value={d.planting_date}
            onChange={(v) => set('planting_date', v)}
            max={TODAY}
          />,
          true,
        )}
        {field(
          'crop-planting-cost',
          'Costo de siembra (COP)',
          <>
            <NumberInput
              id="crop-planting-cost"
              className={INPUT_MOBILE}
              placeholder="0"
              value={d.planting_cost}
              onValueChange={(v) => set('planting_cost', v)}
            />
            <span className="text-xs text-muted-foreground">Escribe 0 si no tuvo costo.</span>
          </>,
          true,
        )}
        {field(
          'crop-maintenance-cost',
          'Costo de ciclo o mantenimiento (COP)',
          <>
            <NumberInput
              id="crop-maintenance-cost"
              className={INPUT_MOBILE}
              placeholder="0"
              value={d.maintenance_cost}
              onValueChange={(v) => set('maintenance_cost', v)}
            />
            <span className="text-xs text-muted-foreground">Escribe 0 si no tuvo costo.</span>
          </>,
          true,
        )}
        {initial && facilities.length > 0 && (
          <div className="md:col-span-2">
            {field(
              'crop-sede',
              'Sede',
              <CustomSelect
                id="crop-sede"
                value={d.facility ? (facilityIdToName.get(d.facility) ?? NO_FACILITY) : NO_FACILITY}
                options={facilityOptions}
                onChange={(v) =>
                  set('facility', v === NO_FACILITY ? '' : (facilityNameToId.get(v) ?? ''))
                }
              />,
            )}
          </div>
        )}
        {field(
          'crop-status',
          'Estado',
          <CustomSelect
            id="crop-status"
            value={CROP_STATUS_LABEL[d.status]}
            options={STATUS_OPTIONS}
            onChange={(v) => set('status', statusFromLabel(v))}
          />,
          true,
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="crop-nota" optional className="mb-0 max-md:text-sm">
            Notas
          </Label>
          <textarea
            id="crop-nota"
            className={TEXTAREA_CLS}
            rows={1}
            maxLength={NOTE_MAX}
            placeholder="Observaciones sobre este cultivo…"
            value={d.note}
            onChange={(e) => set('note', e.target.value)}
          />
          <span className="text-xs text-muted-foreground text-right">
            {d.note.length}/{NOTE_MAX}
          </span>
        </div>
      </FormGrid>
      <div className="mt-4 flex flex-col gap-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="font-semibold text-accent">*</span> Los campos marcados con asterisco son
          obligatorios.
        </span>
        <span className="flex items-center gap-1.5">
          <Icon name="cloud" size={14} />
          Se guarda aunque no tengas conexión.
        </span>
      </div>
    </ModalShell>
  )
}

// ── CropCard: mobile view ─────────────────────────────────────────────────
function CropCard({
  r,
  facilityName,
  onEdit,
  onDelete,
  onDetail,
  canWrite,
  canDelete,
}: {
  r: Crop
  facilityName: string | null
  onEdit: () => void
  onDelete: () => void
  onDetail: () => void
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
        <Avatar initials={cropInitials(r)} size={40} className="size-11 rounded-xl" />
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-base font-semibold text-foreground truncate">{cropName(r)}</span>
            <Badge tone={CROP_STATUS_TONE[r.status]} className="text-2xs">
              {CROP_STATUS_LABEL[r.status]}
            </Badge>
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{r.code}</span>
            <DirtyIndicator isDirty={r._dirty} /> · {fmtHa(Number(r.area_hectares))} ha
          </span>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
            <span>{CROP_TYPE_LABEL[r.type]}</span>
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
              variant="secondary"
              iconLeft={<Icon name="pencil" size={14} />}
              className="flex-1"
              aria-label={`Editar ${r.code}`}
              onClick={onEdit}
            >
              Editar
            </Button>
          )}
          {canDelete && (
            <Button
              variant="danger"
              iconLeft={<Icon name="trash-2" size={14} />}
              className="flex-1"
              aria-label={`Eliminar ${r.code}`}
              onClick={onDelete}
            >
              Eliminar
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// ── CultivosContent ────────────────────────────────────────────────────────
function CultivosContent() {
  const { canWrite, canDelete, canExport, canImport } = useRole()
  const { csvImport: canImportCsv, csvExport: canExportCsv } = useModuleAccess()
  const { facilities } = useActiveFacility()
  const stampFacility = useStampImportFacility()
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
    crops,
    loading,
    error: fetchError,
    refetch,
    create,
    update,
    remove,
    bulkRemove,
  } = useCultivos()
  const takenCropCodes = useTakenCodes('crops')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [colFilters, setCols] = useState<Record<string, ColFilterVal>>({})
  const [openFilter, setOpenFilt] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [modal, setModalRaw] = useState<ModalState | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [noteModal, setNoteModal] = useState<{ crop: Crop } | null>(null)
  const [editNoteText, setEditNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const headerCheckRef = useRef<HTMLInputElement>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const facilityNameById = useMemo(
    () => new Map(facilities.map((f) => [f.id, f.name])),
    [facilities],
  )
  const facilityName = (id: string | null) => (id ? (facilityNameById.get(id) ?? null) : null)

  const data = useMemo(
    () => viewCrops(crops, { query, filters: colFilters, sortKey, sortDir }),
    [crops, query, colFilters, sortKey, sortDir],
  )
  const total = data.length
  const hasActiveFilter = viewHasActiveFilter({ query, filters: colFilters, sortKey, sortDir })

  useEffect(() => {
    setPage(1)
  }, [query, colFilters])

  // A delete can leave the current page past the end.
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  useEffect(() => {
    if (page > lastPage) setPage(lastPage)
  }, [page, lastPage])

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const lockOf = useFacilityLock()
  const rowLock = (r: Crop) => lockOf(r.facility)
  const setModal = useLockedModalSetter(setModalRaw, rowLock, (msg) => showToast(msg, 'error'))

  const setColFilter = (col: string, val: ColFilterVal) => setCols((f) => ({ ...f, [col]: val }))

  const clearAll = () => {
    setCols({})
    setQuery('')
    setSortKey(null)
    setSortDir('asc')
  }

  const onSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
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
      else if (col === 'status') parts.push(`Estado: ${(val as string[]).join(', ')}`)
      else if (col === 'code') parts.push(`Código: "${val as string}"`)
      else if (col === 'variety') parts.push(`Variedad: "${val as string}"`)
      else if (col === 'area') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Área: ${fmtRange(rf, ' ha')}`)
      } else if (col === 'planting_date') {
        const rf = val as RangeFilter
        if (rf.min || rf.max) parts.push(`Siembra: ${fmtRange(rf)}`)
      }
    }
    return parts
  }, [query, colFilters])

  const thProps = {
    sortKey,
    sortDir,
    onSort,
    onFilterChange: setColFilter,
    openFilter,
    setOpenFilter: setOpenFilt,
  }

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
        setModal(null)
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
        setModal(null)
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
      showToast('Nota guardada')
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setSavingNote(false)
    }
  }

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
        triggerDownload(`cultivos_${new Date().toISOString().slice(0, 10)}.csv`, cropsToCsv(data))
        showToast(`Exportadas ${data.length} filas a CSV`)
        logCsvActivity('exportacion', 'cultivos', data.length)
      } finally {
        setExportBusy(false)
      }
    }
    // Same request/check/consume flow for every role, admin included: building
    // the CSV straight away meant an admin's export never touched the backend.
    setExportBusy(true)
    const { approved, id } = await checkExportApproval('cultivos')
    setExportBusy(false)
    if (!approved) {
      setShowExportReq(true)
      return
    }
    await doExport()
    if (id) consumeExportApproval(id)
  }

  const pageHeader = (
    <PageHeader
      title="Cultivos"
      subtitle="Lotes sembrados, área, variedad y estado de cada cultivo."
      actions={
        loading ? undefined : (
          <div className="flex flex-wrap items-center gap-2 max-md:w-full">
            <ScopeBadge className="max-md:mr-auto" />
            {canImport && canImportCsv && (
              <ImportButton
                className="max-md:flex-1"
                onClick={() => guard(() => setModal({ kind: 'import' }))}
              />
            )}
            {canExportCsv && (
              <ExportButton
                className="max-md:flex-1"
                disabled={total === 0 || exportBusy}
                onClick={onExportClick}
              />
            )}
            {canWrite && (
              <Button
                variant="primary"
                iconLeft={<Icon name="sprout" size={16} />}
                className="max-md:flex-1"
                onClick={() => guard(() => setModal({ kind: 'new' }))}
              >
                Nuevo cultivo
              </Button>
            )}
          </div>
        )
      }
    />
  )

  if (loading)
    return (
      <div className="p-4 md:p-6 lg:p-8 flex flex-col gap-4 lg:gap-6">
        {pageHeader}
        <CropsSummaryCards crops={[]} loading />
      </div>
    )
  if (fetchError) return <ErrorScreen message={fetchError} onRetry={refetch} />

  const activeStatus = (colFilters.status as string[] | undefined) ?? []
  const activeType = (colFilters.type as string[] | undefined) ?? []
  const toggleFilter = (col: 'type' | 'status', value: string) => {
    const cur = (colFilters[col] as string[] | undefined) ?? []
    setColFilter(col, cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value])
  }
  const cycleSort = (key: string) => {
    if (sortKey === key && sortDir === 'desc') {
      setSortKey(null)
      setSortDir('asc')
    } else onSort(key)
  }
  const isFormModal = modal?.kind === 'new' || modal?.kind === 'edit' || modal?.kind === 'import'
  const sortLabel = (key: string, asc: string, desc: string) =>
    sortKey === key ? (sortDir === 'asc' ? asc : desc) : 'Sin orden'

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-4 lg:gap-6">
      {/* Filter popover backdrop */}
      {openFilter && <div className="fixed inset-0 z-30" onClick={() => setOpenFilt(null)} />}

      {/* ── Page header ─────────────────────────────────────────────────── */}
      {pageHeader}

      {/* ── Summary cards ───────────────────────────────────────────────── */}
      <CropsSummaryCards crops={data} loading={loading} />

      {/* ── Filters + list ──────────────────────────────────────────────── */}
      <section className="flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:p-4 lg:border-b lg:border-border">
          <div className="flex flex-wrap items-center gap-2 max-lg:order-first">
            <SearchField
              placeholder="Buscar código, variedad o tipo…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="max-lg:w-full lg:w-[280px] lg:h-10 max-md:h-12 max-md:rounded-xl max-md:px-3.5 max-md:[&_input]:text-base"
            />
            {selectedIds.size > 0 && (
              <Badge tone="info" dot={false}>
                {selectedIds.size} {selectedIds.size === 1 ? 'seleccionado' : 'seleccionados'}
              </Badge>
            )}
            {selectedIds.size > 0 && canDelete && (
              <Button
                variant="danger"
                iconLeft={<Icon name="trash-2" size={16} />}
                onClick={() => guard(() => setModal({ kind: 'bulk-delete' }))}
              >
                Eliminar {selectedIds.size} {selectedIds.size === 1 ? 'cultivo' : 'cultivos'}
              </Button>
            )}
            <Button
              variant="secondary"
              iconLeft={<Icon name="x" size={16} />}
              disabled={!hasActiveFilter}
              onClick={clearAll}
            >
              Limpiar filtros
            </Button>
          </div>

          <div className="flex gap-1.5 overflow-x-auto max-lg:-mx-4 max-lg:px-4 lg:flex-wrap [scrollbar-width:none]">
            <Chip
              active={activeStatus.length === 0}
              count={crops.length}
              className="shrink-0 max-md:h-9"
              onClick={() => setColFilter('status', [])}
            >
              Todos
            </Chip>
            {CROP_STATUSES.map((s) => (
              <Chip
                key={s}
                active={activeStatus.includes(CROP_STATUS_LABEL[s])}
                count={crops.filter((c) => c.status === s).length}
                className="shrink-0 max-md:h-9"
                onClick={() => toggleFilter('status', CROP_STATUS_LABEL[s])}
              >
                {CROP_STATUS_LABEL[s]}
              </Chip>
            ))}
          </div>
        </div>

        {/* ── Mobile filters (< lg): tipo + sorting ───────────────────────── */}
        <div className="lg:hidden flex flex-col gap-2">
          <div className="flex gap-1.5 items-center overflow-x-auto max-lg:-mx-4 max-lg:px-4 [scrollbar-width:none]">
            <span className="shrink-0 text-xs font-semibold text-muted-foreground mr-0.5">
              Tipo:
            </span>
            {TYPE_OPTIONS.map((t) => (
              <Chip
                key={t}
                active={activeType.includes(t)}
                className="shrink-0 max-md:h-9"
                onClick={() => toggleFilter('type', t)}
              >
                {t}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 items-center">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">
                Ordenar por código:
              </span>
              <Chip
                active={sortKey === 'code'}
                className="max-md:h-9"
                onClick={() => cycleSort('code')}
              >
                <Icon name="arrow-up-down" size={12} />
                {sortLabel('code', 'A → Z', 'Z → A')}
              </Chip>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Área:</span>
              <Chip
                active={sortKey === 'area'}
                className="max-md:h-9"
                onClick={() => cycleSort('area')}
              >
                <Icon name="arrow-up-down" size={12} />
                {sortLabel('area', 'Menor → Mayor', 'Mayor → Menor')}
              </Chip>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Fecha:</span>
              <Chip
                active={sortKey === 'planting_date'}
                className="max-md:h-9"
                onClick={() => cycleSort('planting_date')}
              >
                <Icon name="calendar" size={12} />
                {sortLabel('planting_date', 'Ant. → Rec.', 'Rec. → Ant.')}
              </Chip>
            </div>
          </div>
        </div>

        {data.length === 0 && (
          <EmptyState
            icon={
              <Icon
                name={crops.length === 0 && !hasActiveFilter ? 'sprout' : 'search-x'}
                size={36}
                className="text-muted-foreground/40"
              />
            }
            className="text-center"
            action={
              crops.length === 0 && !hasActiveFilter ? (
                canWrite && (
                  <Button
                    variant="primary"
                    iconLeft={<Icon name="sprout" size={16} />}
                    className="mt-2"
                    onClick={() => guard(() => setModal({ kind: 'new' }))}
                  >
                    Nuevo cultivo
                  </Button>
                )
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={<Icon name="x" size={14} />}
                  className="mt-1"
                  onClick={clearAll}
                >
                  Limpiar filtros
                </Button>
              )
            }
          >
            {crops.length === 0 && !hasActiveFilter ? (
              <>
                <span className="text-base font-semibold text-foreground">
                  Sin cultivos registrados
                </span>
                <span>Agrega tu primer cultivo o impórtalos desde una plantilla.</span>
              </>
            ) : (
              <>
                <span className="text-base font-semibold text-foreground">Sin resultados</span>
                {filterSummary.length > 0 && (
                  <span className="text-xs max-w-sm leading-relaxed">
                    {filterSummary.join(' · ')}
                  </span>
                )}
              </>
            )}
          </EmptyState>
        )}

        {/* ── Mobile card list (< lg) ──────────────────────────────────────── */}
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
                  canWrite={canWrite}
                  canDelete={canDelete}
                />
              </div>
            ))}
          </div>
        )}

        {/* ── Desktop table (lg+) ─────────────────────────────────────────── */}
        {data.length > 0 && (
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="sticky top-0 z-[35]">
                <tr>
                  {canDelete && (
                    <th className="bg-background border-b border-border px-4 py-2.5 w-11">
                      <input
                        ref={headerCheckRef}
                        type="checkbox"
                        aria-label="Seleccionar todos"
                        className="size-[18px] cursor-pointer accent-primary align-middle"
                        checked={allSelectedOnPage}
                        onChange={toggleSelectAll}
                      />
                    </th>
                  )}
                  <ThSortable
                    col="code"
                    label="Código"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['code'] ?? null}
                  />
                  <ThSortable
                    col="type"
                    label="Tipo"
                    {...thProps}
                    filterKind="multi"
                    filterOpts={TYPE_OPTIONS}
                    filterValue={colFilters['type'] ?? null}
                  />
                  <ThSortable
                    col="variety"
                    label="Variedad"
                    {...thProps}
                    filterKind="text"
                    filterValue={colFilters['variety'] ?? null}
                  />
                  <ThSortable
                    col="planting_date"
                    label="Siembra"
                    {...thProps}
                    filterKind="daterange"
                    filterValue={colFilters['planting_date'] ?? null}
                  />
                  <ThSortable
                    col="area"
                    label="Área"
                    {...thProps}
                    filterKind="range"
                    rangeDecimals={2}
                    filterValue={colFilters['area'] ?? null}
                    numeric
                  />
                  <ThSortable
                    col="status"
                    label="Estado"
                    {...thProps}
                    filterKind="multi"
                    filterOpts={STATUS_OPTIONS}
                    filterValue={colFilters['status'] ?? null}
                  />
                  <th className={cn(TH_STATIC, colMinWidth('Sede'))}>Sede</th>
                  <th className={cn(TH_STATIC, colMinWidth('Notas'))}>Notas</th>
                  {hasActions && (
                    <th className={cn(TH_STATIC, 'text-right', colMinWidth('Acciones'))}>
                      Acciones
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {displayData.map((r) => (
                  <tr
                    key={r.id}
                    {...lockedRowProps(rowLock(r))}
                    className={cn(
                      'border-b border-muted last:border-0 hover:bg-background transition-colors duration-[120ms]',
                      selectedIds.has(r.id) && 'bg-primary-50 hover:bg-primary-50',
                      rowLock(r) && LOCKED_ROW_CLASS,
                    )}
                  >
                    {canDelete && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${r.code}`}
                          className="size-[18px] cursor-pointer accent-primary align-middle"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleSelect(r.id)}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {r.code}
                      <DirtyIndicator isDirty={r._dirty} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar initials={cropInitials(r)} />
                        <button
                          type="button"
                          onClick={() => setModal({ kind: 'detail', row: r })}
                          className="font-semibold text-foreground hover:text-primary hover:underline underline-offset-2 cursor-pointer transition-colors duration-[120ms] text-left"
                        >
                          {CROP_TYPE_LABEL[r.type]}
                        </button>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{r.variety || '-'}</td>
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                      {fmtDate(r.planting_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums whitespace-nowrap">
                      {fmtHa(Number(r.area_hectares))} ha
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={CROP_STATUS_TONE[r.status]}>{CROP_STATUS_LABEL[r.status]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {facilityName(r.facility) ?? '-'}
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <ExpandableNote
                        note={r.note || null}
                        onEdit={() => guard(() => openNoteEditor(r))}
                        canWrite={canWrite}
                      />
                    </td>
                    {hasActions && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canWrite && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Editar ${r.code}`}
                            title={isBlocked ? 'Compra un plan para continuar' : 'Editar'}
                            onClick={() => guard(() => setModal({ kind: 'edit', row: r }))}
                          >
                            <Icon name="pencil" size={16} />
                          </IconButton>
                        )}
                        {canDelete && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar ${r.code}`}
                            title={isBlocked ? 'Compra un plan para continuar' : 'Eliminar'}
                            className="text-destructive-900 enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
                            onClick={() => guard(() => setModal({ kind: 'delete', row: r }))}
                          >
                            <Icon name="trash-2" size={16} />
                          </IconButton>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {total > 0 && (
          <div className="max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:overflow-hidden">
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
          </div>
        )}
      </section>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {modal && modal.kind !== 'detail' && (
        <ModalOverlay flush={isFormModal} onClose={() => setModal(null)}>
          {modal.kind === 'import' && (
            <CsvImportModal
              title="Importar cultivos desde CSV o Excel"
              subtitle="Columnas requeridas: Codigo, Tipo, Variedad, Hectareas, Siembra · opcional: Estado, Notas, Sede (nombre exacto de una sede existente; si se deja vacía se usa la sede activa)."
              headers={CSV_HEADERS}
              specs={CROP_CSV_SPECS}
              errorsFilename="cultivos-errores"
              parse={(text) =>
                parseCropsCsv(text, {
                  existingCodes: crops.map((c) => c.code),
                  facilities,
                })
              }
              onCancel={() => setModal(null)}
              onImport={async (rows): Promise<CsvImportOutcome> => {
                // Rows with no facility of their own (no "Sede" column, or a
                // blank cell) are born into the facility on screen, same as a
                // manual create in useCultivos.create.
                const result = await importCrops(stampFacility(rows))
                if (result.status === 'VALIDATION_FAILED') return result
                setModal(null)
                await refetch()
                showToast(
                  `${result.created} ${result.created === 1 ? 'cultivo importado' : 'cultivos importados'}`,
                )
                logCsvImport('cultivos', result)
                return { status: 'OK' }
              }}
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
              facilities={facilities}
              onCancel={() => setModal(null)}
              onSave={async (draft) => {
                try {
                  if (modal.kind === 'new') {
                    await create(draft)
                    setModal(null)
                    showToast(`${draft.code} agregado`)
                  } else {
                    await update(modal.row.id, draft)
                    setModal(null)
                    showToast(`${draft.code} actualizado`)
                  }
                } catch (e) {
                  showToast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}
            />
          )}

          {modal.kind === 'delete' && (
            <ModalShell
              icon="trash-2"
              tone="danger"
              size="sm"
              title="Eliminar cultivo"
              subtitle="Esta acción no se puede deshacer."
              onClose={() => setModal(null)}
              footer={
                <>
                  <Button
                    variant="secondary"
                    iconLeft={<Icon name="x" size={16} />}
                    onClick={() => setModal(null)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    iconLeft={<Icon name="trash-2" size={16} />}
                    onClick={async () => {
                      try {
                        await remove(modal.row.id)
                        setModal(null)
                        showToast(`${modal.row.code} eliminado`)
                      } catch (e) {
                        showToast(e instanceof Error ? e.message : String(e), 'error')
                      }
                    }}
                  >
                    Eliminar
                  </Button>
                </>
              }
            >
              <p className="m-0 text-md text-foreground">
                ¿Seguro que quieres eliminar <strong>{cropName(modal.row)}</strong> (
                {modal.row.code}) del registro?
              </p>
            </ModalShell>
          )}

          {modal.kind === 'bulk-delete' && (
            <ModalShell
              icon="trash-2"
              tone="danger"
              size="sm"
              title={`Eliminar ${selectedIds.size} ${selectedIds.size === 1 ? 'cultivo' : 'cultivos'}`}
              subtitle="Esta acción no se puede deshacer."
              onClose={() => setModal(null)}
              footer={
                <>
                  <Button
                    variant="secondary"
                    iconLeft={<Icon name="x" size={16} />}
                    onClick={() => setModal(null)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    iconLeft={<Icon name="trash-2" size={16} />}
                    disabled={bulkDeleting}
                    onClick={confirmBulkDelete}
                  >
                    {bulkDeleting ? 'Eliminando…' : 'Eliminar'}
                  </Button>
                </>
              }
            >
              <p className="m-0 text-md text-foreground">
                ¿Seguro que quieres eliminar <strong>{selectedIds.size}</strong>{' '}
                {selectedIds.size === 1 ? 'cultivo' : 'cultivos'} del registro?
              </p>
            </ModalShell>
          )}
        </ModalOverlay>
      )}

      {modal?.kind === 'detail' && (
        <CropDetailModal
          crop={modal.row}
          facilityName={facilityName(modal.row.facility)}
          onClose={() => setModal(null)}
          onEdit={canWrite ? (row) => guard(() => setModal({ kind: 'edit', row })) : undefined}
          onDelete={canDelete ? (row) => guard(() => setModal({ kind: 'delete', row })) : undefined}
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
                <Button
                  variant="secondary"
                  iconLeft={<Icon name="x" size={16} />}
                  onClick={() => setNoteModal(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  iconLeft={<Icon name="save" size={16} />}
                  disabled={savingNote}
                  onClick={saveNote}
                >
                  {savingNote ? 'Guardando…' : 'Guardar'}
                </Button>
              </>
            }
          >
            <div className="flex flex-col gap-2">
              <textarea
                autoFocus
                maxLength={NOTE_MAX}
                value={editNoteText}
                onChange={(e) => {
                  setEditNoteText(e.target.value)
                  setNoteError(null)
                }}
                rows={1}
                aria-label="Nota del cultivo"
                className={TEXTAREA_CLS}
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

      {/* ── Toast ───────────────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed right-4 top-4 md:right-6 md:top-6 z-[200] pointer-events-none">
          <div
            className={cn(
              'flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg text-md font-medium text-white animate-tc-fade-up',
              toast.kind === 'error' ? 'bg-destructive-900' : 'bg-primary',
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

// ── Export ─────────────────────────────────────────────────────────────────
export function CultivosPage() {
  return (
    <AppLayout activeNav="cultivos">
      <CultivosContent />
    </AppLayout>
  )
}
