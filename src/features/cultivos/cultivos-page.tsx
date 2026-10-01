import { useEffect, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { EmptyState } from '@/components/molecules/empty-state'
import { InputGroup } from '@/components/molecules/input-group'
import { ModalFrame } from '@/components/molecules/modal-frame'
import { NativeSelect } from '@/components/molecules/native-select'
import { Notice } from '@/components/molecules/notice'
import { PageHeader } from '@/components/molecules/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { TextAction } from '@/components/ui/text-action'
import { useActiveFacility } from '@/context/facility-context'
import { useCultivos } from '@/hooks/useCultivos'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import { useRole } from '@/hooks/useRole'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import { exportBlockedMessage } from '@/lib/plan'
import { cn } from '@/lib/utils'
import { todayInBogota } from '@/lib/dates'
import { logCsvActivity } from '@/services/csvActivity'
import { checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { importCrops } from './cultivosService'
import {
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  isCropStatus,
  isCropType,
  type Crop,
  type CropDraft,
  type CropStatus,
  type CropType,
} from './types'

const CSV_HEADERS = ['code', 'type', 'variety', 'area_hectares', 'planting_date', 'status', 'note']

const CSV_TEMPLATE =
  CSV_HEADERS.join(',') +
  '\nPLA-001,platano,Hartón,2.50,2026-01-15,activo,Lote de la ladera norte' +
  '\nCAC-001,cacao,CCN-51,1.75,2025-11-02,activo,'

function triggerDownload(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCSV(rows: Crop[]) {
  const head = CSV_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [r.code, r.type, r.variety, r.area_hectares, r.planting_date, r.status, r.note]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}

const EMPTY_DRAFT: CropDraft = {
  code: '',
  type: 'platano',
  variety: '',
  area_hectares: '',
  planting_date: '',
  status: 'activo',
  facility: null,
  note: '',
}

const STATUS_BADGE: Record<CropStatus, 'success' | 'info' | 'error' | 'neutral'> = {
  activo: 'success',
  cosechado: 'info',
  perdido: 'error',
  otro: 'neutral',
}

const STATUS_PLURAL: Record<CropStatus, string> = {
  activo: 'activos',
  cosechado: 'cosechados',
  perdido: 'perdidos',
  otro: 'otros',
}

// Mobile: inputs are 48px high with a 12px radius.
const MOBILE_FIELD = 'max-md:h-12 max-md:rounded-xl max-md:text-base'
const TH = 'px-5 py-2.5 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground'

const fmtHa = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 })

function parseCsv(text: string): { rows: CropDraft[]; errors: string[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const errors: string[] = []
  if (lines.length < 2) return { rows: [], errors: ['El archivo no tiene filas de datos.'] }

  const header = lines[0].split(',').map((h) => h.trim())
  const missing = CSV_HEADERS.filter((h) => h !== 'note' && !header.includes(h))
  if (missing.length > 0) {
    return { rows: [], errors: [`Faltan columnas obligatorias: ${missing.join(', ')}.`] }
  }

  const rows: CropDraft[] = []
  lines.slice(1).forEach((line, i) => {
    const cells = line.split(',')
    const value = (name: string) => (cells[header.indexOf(name)] ?? '').trim()
    const type = value('type').toLowerCase()
    const status = value('status').toLowerCase() || 'activo'
    const row = i + 2

    if (!isCropType(type)) {
      errors.push(`Fila ${row}: "${value('type')}" no es un tipo válido.`)
      return
    }
    if (!isCropStatus(status)) {
      errors.push(`Fila ${row}: "${value('status')}" no es un estado válido.`)
      return
    }
    if (!value('code')) {
      errors.push(`Fila ${row}: el código es obligatorio.`)
      return
    }
    if (!(Number(value('area_hectares')) > 0)) {
      errors.push(`Fila ${row}: la superficie debe ser un número mayor a 0.`)
      return
    }

    rows.push({
      code: value('code'),
      type,
      variety: value('variety'),
      area_hectares: value('area_hectares'),
      planting_date: value('planting_date'),
      status,
      facility: null,
      note: value('note'),
    })
  })

  return { rows, errors }
}

function CropForm({
  initial,
  onCancel,
  onSave,
}: {
  initial?: Crop
  onCancel: () => void
  onSave: (draft: CropDraft) => Promise<void>
}) {
  const [draft, setDraft] = useState<CropDraft>(initial ? { ...initial } : { ...EMPTY_DRAFT })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof CropDraft>(key: K, value: CropDraft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSave(draft)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalFrame
      icon={<Icon name="sprout" size={18} />}
      iconTone="success"
      title={initial ? `Editar ${initial.code}` : 'Nuevo cultivo'}
      subtitle={
        initial
          ? 'Modifica los campos y guarda los cambios.'
          : 'El código se sugiere según el tipo de cultivo.'
      }
      onClose={onCancel}
      className="md:max-w-[600px]"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            iconLeft={<Icon name="x" size={15} />}
            onClick={onCancel}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="crop-form"
            variant="primary"
            iconLeft={<Icon name="save" size={15} />}
            loading={busy}
          >
            {initial ? 'Guardar cambios' : 'Crear cultivo'}
          </Button>
        </>
      }
    >
      <form id="crop-form" onSubmit={submit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label htmlFor="crop-type" required size="md" className="mb-0">
            Tipo
          </Label>
          <div id="crop-type" role="group" aria-label="Tipo" className="flex flex-wrap gap-1.5">
            {CROP_TYPES.map((t) => (
              <Chip
                key={t}
                active={draft.type === t}
                className="h-9 px-3.5 max-md:h-10"
                onClick={() => set('type', t)}
              >
                {draft.type === t && <Icon name="check" size={14} />}
                {CROP_TYPE_LABEL[t]}
              </Chip>
            ))}
          </div>
        </div>
        <InputGroup id="crop-code" label="Código" required>
          <Input
            required
            className={cn('font-mono', MOBILE_FIELD)}
            value={draft.code}
            placeholder={`${CROP_TYPE_PREFIX[draft.type]}-001`}
            onChange={(e) => set('code', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <InputGroup id="crop-variety" label="Variedad">
          <Input
            className={MOBILE_FIELD}
            value={draft.variety}
            placeholder="Hartón, CCN-51…"
            onChange={(e) => set('variety', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <InputGroup id="crop-area" label="Hectáreas" required>
          <Input
            required
            className={MOBILE_FIELD}
            type="number"
            step="0.01"
            min="0.01"
            suffix="ha"
            value={draft.area_hectares}
            onChange={(e) => set('area_hectares', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <InputGroup id="crop-date" label="Fecha de siembra" required>
          <Input
            required
            className={MOBILE_FIELD}
            type="date"
            value={draft.planting_date}
            max={todayInBogota()}
            onChange={(e) => set('planting_date', (e.target as HTMLInputElement).value)}
          />
        </InputGroup>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="crop-status" size="md" className="mb-0">
            Estado
          </Label>
          <NativeSelect
            id="crop-status"
            value={draft.status}
            onChange={(e) => set('status', e.target.value as CropStatus)}
          >
            {CROP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CROP_STATUS_LABEL[s]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <Label htmlFor="crop-note" size="md" className="mb-0">
            Observaciones
          </Label>
          <textarea
            id="crop-note"
            rows={2}
            value={draft.note}
            onChange={(e) => set('note', e.target.value)}
            className={cn(
              'min-h-[76px] w-full resize-none rounded-lg border border-border bg-white px-3 py-2.5 text-md text-foreground',
              'placeholder:text-placeholder max-md:rounded-xl max-md:text-base',
              'transition-[border-color,box-shadow] duration-[120ms]',
              'focus:border-primary focus:outline-none focus:ring-[3px] focus:ring-ring',
            )}
          />
        </div>
        {error && (
          <Notice
            tone="error"
            icon={<Icon name="circle-alert" size={16} />}
            className="md:col-span-2"
          >
            {error}
          </Notice>
        )}
      </form>
    </ModalFrame>
  )
}

function CultivosContent() {
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | CropType>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | CropStatus>('all')

  // Debounced the same way the animal list does it (see animales-page.tsx):
  // `search` now hits `GET /crops/`, so a fetch per keystroke would be wasteful.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 300)
    return () => clearTimeout(t)
  }, [query])

  // type/status/search are resolved server-side (`crops/services.py`
  // `get_filtered_crops`); the client no longer re-filters the response.
  const { crops, loading, error, refetch, create, update, remove } = useCultivos({
    search: debouncedQuery,
    type: typeFilter,
    status: statusFilter,
  })
  const { canWrite, canDelete, canImport, canExport, exportBlockedBy } = useRole()
  const { csvExport: canExportCsv } = useModuleAccess()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const { facilityId, facilities } = useActiveFacility()

  const [modal, setModal] = useState<{ kind: 'new' } | { kind: 'edit'; crop: Crop } | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [importBusy, setImportBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [showExportReq, setShowExportReq] = useState(false)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)

  const readOnly = !canWrite || isBlocked || isReadOnly
  const hasActiveFilters = query.trim() !== '' || typeFilter !== 'all' || statusFilter !== 'all'
  const filtered = crops

  const showToast = (text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    setTimeout(() => setToast(null), 3000)
  }

  const totalHectares = filtered.reduce((sum, c) => sum + Number(c.area_hectares || 0), 0)

  const handleImport = async (file: File) => {
    setImportBusy(true)
    setImportErrors([])
    try {
      const { rows, errors } = parseCsv(await file.text())
      if (errors.length > 0) {
        setImportErrors(errors)
        return
      }
      const result = await importCrops(rows.map((r) => ({ ...r, facility: facilityId })))
      if (result.status === 'VALIDATION_FAILED') {
        setImportErrors(
          result.errors.map((e) => `Fila ${e.row}: ${Object.values(e.fields).flat().join('; ')}`),
        )
        return
      }
      showToast(
        `${result.created} ${result.created === 1 ? 'cultivo importado' : 'cultivos importados'}`,
      )
      logCsvActivity('importacion', 'cultivos', result.created)
      setImportOpen(false)
      await refetch()
    } catch (e) {
      setImportErrors([e instanceof Error ? e.message : String(e)])
    } finally {
      setImportBusy(false)
    }
  }

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Cargando cultivos…</div>
  if (error) return <ErrorScreen message={error} onRetry={refetch} />

  const facilityName = (id: string | null) =>
    id ? (facilities.find((f) => f.id === id)?.name ?? null) : null

  const statusCount = (s: CropStatus) => filtered.filter((c) => c.status === s).length
  const hectaresByType = CROP_TYPES.map((t) => ({
    type: t,
    ha: filtered
      .filter((c) => c.type === t)
      .reduce((sum, c) => sum + Number(c.area_hectares || 0), 0),
  })).filter((r) => r.ha > 0)
  const maxHa = Math.max(...hectaresByType.map((r) => r.ha), 0)

  const newCrop = () => setModal({ kind: 'new' })
  const removeCrop = async (crop: Crop) => {
    try {
      await remove(crop.id)
      showToast(`Cultivo ${crop.code} eliminado`)
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error')
    }
  }
  const showActions = !readOnly || canDelete
  const canRemove = canDelete && !isBlocked && !isReadOnly

  return (
    <div className="space-y-4 p-4 md:space-y-6 md:p-6 lg:p-8">
      <PageHeader
        title="Cultivos"
        subtitle="Lotes sembrados, área, variedad y estado de cada cultivo."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ScopeBadge scoped />
            {canImport && (
              <Button
                variant="secondary"
                iconLeft={<Icon name="upload" size={15} />}
                onClick={() => {
                  setImportErrors([])
                  setImportOpen(true)
                }}
              >
                Importar
              </Button>
            )}
            {canExportCsv && (
              <Button
                variant="secondary"
                iconLeft={<Icon name="download" size={15} />}
                disabled={filtered.length === 0 || exportBusy}
                onClick={async () => {
                  if (!canExport) {
                    showToast(exportBlockedMessage(exportBlockedBy), 'error')
                    return
                  }
                  // Same request/check/consume flow for every role, admin
                  // included: skipping it for admins meant an admin's export
                  // never touched the backend at all (audit 2.13 follow-up).
                  setExportBusy(true)
                  const { approved, id } = await checkExportApproval('cultivos')
                  setExportBusy(false)
                  if (!approved) {
                    setShowExportReq(true)
                    return
                  }
                  triggerDownload(
                    `cultivos_${new Date().toISOString().slice(0, 10)}.csv`,
                    toCSV(filtered),
                  )
                  showToast(`Exportadas ${filtered.length} filas a CSV`)
                  logCsvActivity('exportacion', 'cultivos', filtered.length)
                  if (id) consumeExportApproval(id)
                }}
              >
                Exportar
              </Button>
            )}
            {!readOnly && (
              <Button
                variant="primary"
                iconLeft={<Icon name="plus" size={15} />}
                className="max-md:hidden"
                onClick={newCrop}
              >
                Nuevo cultivo
              </Button>
            )}
          </div>
        }
      />

      {/* Summary cards (desktop) */}
      <div className="hidden gap-4 md:grid md:grid-cols-[1fr_1fr_1.6fr]">
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-white px-5 py-[18px]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Área sembrada</span>
            <span className="text-primary">
              <Icon name="map" size={18} />
            </span>
          </div>
          <span className="flex items-baseline gap-1.5">
            <span className="tc-kpi tabular-nums text-foreground">{fmtHa(totalHectares)}</span>
            <span className="text-md font-medium text-muted-foreground">ha</span>
          </span>
          <span className="text-xs text-muted-foreground">
            en {filtered.length} {filtered.length === 1 ? 'cultivo' : 'cultivos'}
          </span>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-white px-5 py-[18px]">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Cultivos por estado</span>
            <span className="text-primary">
              <Icon name="activity" size={18} />
            </span>
          </div>
          <span className="tc-kpi tabular-nums text-foreground">{filtered.length}</span>
          <div className="flex flex-wrap gap-1.5">
            {CROP_STATUSES.filter((s) => statusCount(s) > 0).map((s) => (
              <Badge key={s} tone={STATUS_BADGE[s]} dot={false} className="px-2 py-0.5">
                {statusCount(s)}{' '}
                {statusCount(s) === 1 ? CROP_STATUS_LABEL[s].toLowerCase() : STATUS_PLURAL[s]}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-white px-5 py-[18px]">
          <span className="text-sm font-medium text-muted-foreground">Hectáreas por tipo</span>
          <div className="flex flex-col gap-2.5">
            {hectaresByType.length === 0 && (
              <span className="text-xs text-muted-foreground">—</span>
            )}
            {hectaresByType.map((r) => (
              <div
                key={r.type}
                className="grid grid-cols-[70px_1fr_56px] items-center gap-2.5 text-xs"
              >
                <span className="font-semibold">{CROP_TYPE_LABEL[r.type]}</span>
                <span className="h-2 overflow-hidden rounded-pill bg-muted">
                  <span
                    className="block h-full rounded-pill bg-primary-400"
                    style={{ width: `${(r.ha / maxHa) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums text-muted-foreground">
                  {fmtHa(r.ha)} ha
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mini stats (mobile) */}
      <div className="grid grid-cols-3 gap-2.5 md:hidden">
        {[
          { label: 'Hectáreas', value: fmtHa(totalHectares), cls: 'text-foreground' },
          { label: 'Activos', value: statusCount('activo'), cls: 'text-success-foreground' },
          { label: 'Perdido', value: statusCount('perdido'), cls: 'text-destructive-900' },
        ].map((s) => (
          <div
            key={s.label}
            className="flex flex-col gap-0.5 rounded-xl border border-border bg-white px-3 py-2.5"
          >
            <span className={cn('text-xl font-bold tabular-nums', s.cls)}>{s.value}</span>
            <span className="text-2xs text-muted-foreground">{s.label}</span>
          </div>
        ))}
      </div>

      <section className="md:overflow-hidden md:rounded-xl md:border md:border-border md:bg-white">
        {/* Type chips + search + status */}
        <div className="flex flex-col gap-3 pb-4 md:flex-row md:flex-wrap md:items-center md:justify-between md:border-b md:border-border md:p-4">
          <div
            role="group"
            aria-label="Filtrar por tipo"
            className="-mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0"
          >
            <Chip active={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>
              Todos
            </Chip>
            {CROP_TYPES.map((t) => (
              <Chip key={t} active={typeFilter === t} onClick={() => setTypeFilter(t)}>
                {CROP_TYPE_LABEL[t]}
              </Chip>
            ))}
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="md:w-[260px]">
              <Input
                className={MOBILE_FIELD}
                iconLeft={<Icon name="search" size={16} />}
                placeholder="Buscar por código, variedad o nota…"
                value={query}
                onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
              />
            </div>
            <div className="md:w-40">
              <NativeSelect
                size="sm"
                aria-label="Filtrar por estado"
                className="max-md:h-12 max-md:rounded-xl max-md:text-base"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | CropStatus)}
              >
                <option value="all">Todos los estados</option>
                {CROP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {CROP_STATUS_LABEL[s]}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<Icon name="sprout" size={22} />} className="py-12">
            <p className="text-base font-semibold text-foreground">Sin cultivos</p>
            <p>
              {hasActiveFilters
                ? 'Ningún cultivo coincide con los filtros.'
                : 'Registra tu primer cultivo o impórtalos desde una plantilla.'}
            </p>
          </EmptyState>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-3 md:hidden">
              {filtered.map((crop) => (
                <div key={crop.id} className="rounded-[14px] border border-border bg-white p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-[42px] shrink-0 items-center justify-center rounded-xl bg-success-100 text-success-foreground">
                      <Icon name="sprout" size={18} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-base font-semibold leading-snug text-foreground">
                          {CROP_TYPE_LABEL[crop.type]}
                          {crop.variety && ` · ${crop.variety}`}
                        </p>
                        <Badge tone={STATUS_BADGE[crop.status]} className="shrink-0">
                          {CROP_STATUS_LABEL[crop.status]}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{crop.code}</span> ·{' '}
                        {fmtHa(Number(crop.area_hectares))} ha
                        {facilityName(crop.facility) && ` · ${facilityName(crop.facility)}`}
                      </p>
                    </div>
                  </div>
                  {(!readOnly || canRemove) && (
                    <div className="mt-3 flex gap-2 border-t border-muted pt-3">
                      {!readOnly && (
                        <Button
                          variant="secondary"
                          className="flex-1"
                          aria-label={`Editar ${crop.code}`}
                          iconLeft={<Icon name="pencil" size={14} />}
                          onClick={() => setModal({ kind: 'edit', crop })}
                        >
                          Editar
                        </Button>
                      )}
                      {canRemove && (
                        <Button
                          variant="danger"
                          className="flex-1"
                          aria-label={`Eliminar ${crop.code}`}
                          iconLeft={<Icon name="trash-2" size={14} />}
                          onClick={() => removeCrop(crop)}
                        >
                          Eliminar
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-background">
                    <th className={cn(TH, 'text-left')}>Código</th>
                    <th className={cn(TH, 'text-left')}>Tipo</th>
                    <th className={cn(TH, 'text-left')}>Variedad</th>
                    <th className={cn(TH, 'text-left')}>Área</th>
                    <th className={cn(TH, 'text-left')}>Siembra</th>
                    <th className={cn(TH, 'hidden text-left lg:table-cell')}>Sede</th>
                    <th className={cn(TH, 'text-left')}>Estado</th>
                    {showActions && <th className={cn(TH, 'text-right')}>Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((crop) => (
                    <tr
                      key={crop.id}
                      className="border-b border-muted transition-colors duration-[120ms] last:border-0 hover:bg-background"
                    >
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{crop.code}</td>
                      <td className="px-5 py-3">
                        <span className="flex items-center gap-2.5">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-success-100 text-success-foreground">
                            <Icon name="sprout" size={14} />
                          </span>
                          {CROP_TYPE_LABEL[crop.type]}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{crop.variety || '—'}</td>
                      <td className="whitespace-nowrap px-5 py-3 font-semibold tabular-nums">
                        {fmtHa(Number(crop.area_hectares))} ha
                      </td>
                      <td className="px-5 py-3 tabular-nums">{crop.planting_date}</td>
                      <td className="hidden px-5 py-3 text-muted-foreground lg:table-cell">
                        {facilityName(crop.facility) ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Icon name="map-pin" size={14} />
                            {facilityName(crop.facility)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone={STATUS_BADGE[crop.status]}>
                          {CROP_STATUS_LABEL[crop.status]}
                        </Badge>
                      </td>
                      {showActions && (
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-1">
                            {!readOnly && (
                              <IconButton
                                variant="ghost"
                                size="sm"
                                aria-label={`Editar ${crop.code}`}
                                onClick={() => setModal({ kind: 'edit', crop })}
                              >
                                <Icon name="pencil" size={14} />
                              </IconButton>
                            )}
                            {canRemove && (
                              <IconButton
                                variant="ghost"
                                size="sm"
                                aria-label={`Eliminar ${crop.code}`}
                                className="text-destructive enabled:hover:bg-destructive-100 enabled:hover:text-destructive-900"
                                onClick={() => removeCrop(crop)}
                              >
                                <Icon name="trash-2" size={14} />
                              </IconButton>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hidden px-5 py-3 text-sm text-muted-foreground md:block">
              Mostrando {filtered.length} {filtered.length === 1 ? 'cultivo' : 'cultivos'}
            </p>
          </>
        )}
      </section>

      {/* Mobile FAB */}
      {!readOnly && (
        <Button
          variant="primary"
          size="fab"
          iconLeft={<Icon name="plus" size={20} />}
          className="fixed bottom-[102px] right-4 z-20 md:hidden"
          onClick={newCrop}
        >
          Nuevo cultivo
        </Button>
      )}

      {modal && (
        <CropForm
          initial={modal.kind === 'edit' ? modal.crop : undefined}
          onCancel={() => setModal(null)}
          onSave={async (draft) => {
            if (modal.kind === 'new') {
              await create(draft)
              showToast('Cultivo creado')
            } else {
              await update(modal.crop.id, draft)
              showToast('Cultivo actualizado')
            }
            setModal(null)
          }}
        />
      )}

      {importOpen && (
        <ModalFrame
          icon={<Icon name="upload" size={18} />}
          title="Importar cultivos"
          subtitle={
            <>
              Columnas: <span className="font-mono">{CSV_HEADERS.join(', ')}</span>. Tipos
              aceptados: <span className="font-mono">{CROP_TYPES.join(', ')}</span>.
            </>
          }
          onClose={() => setImportOpen(false)}
          footer={
            <Button
              variant="secondary"
              iconLeft={<Icon name="x" size={15} />}
              onClick={() => setImportOpen(false)}
            >
              Cerrar
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <TextAction
              icon={<Icon name="download" size={14} />}
              onClick={() => triggerDownload('plantilla_cultivos.csv', CSV_TEMPLATE)}
            >
              Descargar plantilla
            </TextAction>
            <label
              className={cn(
                'flex cursor-pointer flex-col items-center gap-1 rounded-xl border-[1.5px] border-dashed border-border-strong bg-background px-5 py-8 text-center',
                'transition-[border-color,background-color] duration-[120ms] hover:border-primary hover:bg-primary-50',
                'focus-within:ring-[3px] focus-within:ring-ring',
                importBusy && 'cursor-not-allowed opacity-45',
              )}
            >
              <Icon name="upload" size={28} className="text-muted-foreground" />
              <span className="text-md font-semibold">
                {importBusy ? 'Importando…' : 'Selecciona un archivo CSV'}
              </span>
              <input
                type="file"
                accept=".csv"
                disabled={importBusy}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleImport(file)
                }}
              />
            </label>
            {importErrors.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-destructive-300 bg-destructive-100 px-3.5 py-3">
                {importErrors.map((err, i) => (
                  <p
                    key={`${i}-${err}`}
                    className="flex items-start gap-1.5 text-xs text-destructive-900"
                  >
                    <Icon name="alert-triangle" size={12} className="mt-0.5 shrink-0" />
                    {err}
                  </p>
                ))}
              </div>
            )}
          </div>
        </ModalFrame>
      )}

      {showExportReq && (
        <ExportRequestModal
          module="cultivos"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}

      {toast && (
        <div className="pointer-events-none fixed right-6 top-6 z-[400]">
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-4 py-3 text-sm text-white shadow-lg',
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

export function CultivosPage() {
  return (
    <AppLayout activeNav="cultivos">
      <CultivosContent />
    </AppLayout>
  )
}
