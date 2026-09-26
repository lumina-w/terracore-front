import { useEffect, useState } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorScreen } from '@/components/shared/ErrorScreen'
import { ExportRequestModal } from '@/components/ExportRequestModal'
import { ScopeBadge } from '@/components/shared/ScopeBadge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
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

const STATUS_TONE: Record<CropStatus, string> = {
  activo: 'bg-success-100 text-success-foreground border-success-300',
  cosechado: 'bg-info-100 text-info-foreground border-info-100',
  perdido: 'bg-destructive-100 text-destructive-900 border-destructive-200',
  otro: 'bg-muted text-muted-foreground border-border',
}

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
    <form onSubmit={submit} className="space-y-3.5">
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <label htmlFor="crop-code" className="text-xs font-semibold text-foreground">
            Código *
          </label>
          <Input
            id="crop-code"
            required
            value={draft.code}
            placeholder={`${CROP_TYPE_PREFIX[draft.type]}-001`}
            onChange={(e) => set('code', (e.target as HTMLInputElement).value)}
          />
        </div>
        <div>
          <label htmlFor="crop-type" className="text-xs font-semibold text-foreground">
            Tipo *
          </label>
          <select
            id="crop-type"
            value={draft.type}
            onChange={(e) => set('type', e.target.value as CropType)}
            className="w-full h-9 pl-3 pr-8 border border-border rounded-lg text-sm bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
          >
            {CROP_TYPES.map((t) => (
              <option key={t} value={t}>
                {CROP_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="crop-variety" className="text-xs font-semibold text-foreground">
            Variedad
          </label>
          <Input
            id="crop-variety"
            value={draft.variety}
            placeholder="Hartón, CCN-51…"
            onChange={(e) => set('variety', (e.target as HTMLInputElement).value)}
          />
        </div>
        <div>
          <label htmlFor="crop-area" className="text-xs font-semibold text-foreground">
            Hectáreas *
          </label>
          <Input
            id="crop-area"
            required
            type="number"
            step="0.01"
            min="0.01"
            value={draft.area_hectares}
            onChange={(e) => set('area_hectares', (e.target as HTMLInputElement).value)}
          />
        </div>
        <div>
          <label htmlFor="crop-date" className="text-xs font-semibold text-foreground">
            Fecha de siembra *
          </label>
          <Input
            id="crop-date"
            required
            type="date"
            value={draft.planting_date}
            max={todayInBogota()}
            onChange={(e) => set('planting_date', (e.target as HTMLInputElement).value)}
          />
        </div>
        <div>
          <label htmlFor="crop-status" className="text-xs font-semibold text-foreground">
            Estado
          </label>
          <select
            id="crop-status"
            value={draft.status}
            onChange={(e) => set('status', e.target.value as CropStatus)}
            className="w-full h-9 pl-3 pr-8 border border-border rounded-lg text-sm bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
          >
            {CROP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CROP_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="crop-note" className="text-xs font-semibold text-foreground">
          Observaciones
        </label>
        <textarea
          id="crop-note"
          rows={2}
          value={draft.note}
          onChange={(e) => set('note', e.target.value)}
          className="w-full px-3 py-2 border border-border rounded-lg text-sm bg-card focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
        />
      </div>
      {error && <p className="text-xs text-destructive-900">{error}</p>}
      <div className="flex gap-2 justify-end">
        <Button type="button" variant="secondary" size="md" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" size="md" loading={busy}>
          {initial ? 'Guardar cambios' : 'Crear cultivo'}
        </Button>
      </div>
    </form>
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
  const { isAdmin, canWrite, canDelete, canImport, canExport, exportBlockedBy } = useRole()
  const { csvExport: canExportCsv } = useModuleAccess()
  const { isBlocked, isReadOnly } = useTrialGuard()
  const { facilityId } = useActiveFacility()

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

  return (
    <div className="p-4 md:p-6 lg:p-8 space-y-4 md:space-y-6">
      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">Cultivos</h1>
            <ScopeBadge scoped />
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {filtered.length} {filtered.length === 1 ? 'cultivo' : 'cultivos'} ·{' '}
            {totalHectares.toLocaleString('es-CO', { maximumFractionDigits: 2 })} hectáreas
          </p>
        </div>
        <div className="flex gap-2">
          {canImport && (
            <Button
              variant="secondary"
              size="md"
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
              size="md"
              iconLeft={<Icon name="download" size={15} />}
              disabled={filtered.length === 0 || exportBusy}
              onClick={async () => {
                if (!canExport) {
                  showToast(exportBlockedMessage(exportBlockedBy), 'error')
                  return
                }
                if (!isAdmin) {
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
                  return
                }
                triggerDownload(
                  `cultivos_${new Date().toISOString().slice(0, 10)}.csv`,
                  toCSV(filtered),
                )
                showToast(`Exportadas ${filtered.length} filas a CSV`)
                logCsvActivity('exportacion', 'cultivos', filtered.length)
              }}
            >
              Exportar
            </Button>
          )}
          {!readOnly && (
            <Button
              variant="primary"
              size="md"
              iconLeft={<Icon name="plus" size={15} />}
              onClick={() => setModal({ kind: 'new' })}
            >
              Nuevo cultivo
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 min-[900px]:flex-row min-[900px]:items-center">
        <div className="w-full min-[900px]:max-w-[320px]">
          <Input
            iconLeft={<Icon name="search" size={16} />}
            placeholder="Buscar por código, variedad o nota…"
            value={query}
            onChange={(e) => setQuery((e.target as HTMLInputElement).value)}
          />
        </div>
        <select
          aria-label="Filtrar por tipo"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | CropType)}
          className="h-9 pl-3 pr-8 border border-border rounded-lg text-sm bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
        >
          <option value="all">Todos los tipos</option>
          {CROP_TYPES.map((t) => (
            <option key={t} value={t}>
              {CROP_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | CropStatus)}
          className="h-9 pl-3 pr-8 border border-border rounded-lg text-sm bg-card cursor-pointer focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring"
        >
          <option value="all">Todos los estados</option>
          {CROP_STATUSES.map((s) => (
            <option key={s} value={s}>
              {CROP_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-card border border-border rounded-lg shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-5 text-center">
            <p className="text-base font-semibold text-muted-foreground mb-1">Sin cultivos</p>
            <p className="text-sm text-muted-foreground">
              {hasActiveFilters
                ? 'Ningún cultivo coincide con los filtros.'
                : 'Registra tu primer cultivo o impórtalos desde una plantilla.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-muted border-b border-border text-xs text-muted-foreground">
                  <th className="text-left px-3 py-2 font-semibold">Código</th>
                  <th className="text-left px-3 py-2 font-semibold">Tipo</th>
                  <th className="text-left px-3 py-2 font-semibold">Variedad</th>
                  <th className="text-right px-3 py-2 font-semibold">Hectáreas</th>
                  <th className="text-left px-3 py-2 font-semibold">Siembra</th>
                  <th className="text-left px-3 py-2 font-semibold">Estado</th>
                  {(!readOnly || canDelete) && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((crop) => (
                  <tr
                    key={crop.id}
                    className="hover:bg-muted/60 transition-colors duration-[120ms]"
                  >
                    <td className="px-3 py-2 font-mono text-xs">{crop.code}</td>
                    <td className="px-3 py-2">{CROP_TYPE_LABEL[crop.type]}</td>
                    <td className="px-3 py-2 text-muted-foreground">{crop.variety || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {Number(crop.area_hectares).toLocaleString('es-CO', {
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{crop.planting_date}</td>
                    <td className="px-3 py-2">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                          STATUS_TONE[crop.status],
                        )}
                      >
                        {CROP_STATUS_LABEL[crop.status]}
                      </span>
                    </td>
                    {(!readOnly || canDelete) && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          {!readOnly && (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Editar ${crop.code}`}
                              iconLeft={<Icon name="pencil" size={14} />}
                              onClick={() => setModal({ kind: 'edit', crop })}
                            />
                          )}
                          {canDelete && !isBlocked && !isReadOnly && (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Eliminar ${crop.code}`}
                              iconLeft={<Icon name="trash-2" size={14} />}
                              onClick={async () => {
                                try {
                                  await remove(crop.id)
                                  showToast(`Cultivo ${crop.code} eliminado`)
                                } catch (e) {
                                  showToast(e instanceof Error ? e.message : String(e), 'error')
                                }
                              }}
                            />
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setModal(null)}
        >
          <div
            className="bg-card rounded-xl shadow-2xl border border-border max-w-[560px] w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-foreground mb-4">
              {modal.kind === 'new' ? 'Nuevo cultivo' : `Editar ${modal.crop.code}`}
            </h2>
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
          </div>
        </div>
      )}

      {importOpen && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="bg-card rounded-xl shadow-2xl border border-border max-w-[560px] w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-foreground mb-1">Importar cultivos</h2>
            <p className="text-xs text-muted-foreground mb-3">
              Columnas: <span className="font-mono">{CSV_HEADERS.join(', ')}</span>. Tipos
              aceptados: <span className="font-mono">{CROP_TYPES.join(', ')}</span>.
            </p>
            <TextAction onClick={() => triggerDownload('plantilla_cultivos.csv', CSV_TEMPLATE)}>
              Descargar plantilla
            </TextAction>
            <input
              type="file"
              accept=".csv"
              disabled={importBusy}
              className="mt-3 block w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleImport(file)
              }}
            />
            {importErrors.length > 0 && (
              <div className="mt-3 max-h-48 overflow-y-auto rounded-md bg-destructive-50 border border-destructive-200 px-3 py-2">
                {importErrors.map((err, i) => (
                  <p
                    key={`${i}-${err}`}
                    className="text-xs text-destructive-900 flex items-start gap-1"
                  >
                    <Icon name="alert-triangle" size={12} />
                    {err}
                  </p>
                ))}
              </div>
            )}
            <div className="flex justify-end mt-4">
              <Button variant="secondary" size="md" onClick={() => setImportOpen(false)}>
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}

      {showExportReq && (
        <ExportRequestModal
          module="cultivos"
          rowCount={filtered.length}
          onClose={() => setShowExportReq(false)}
        />
      )}

      {toast && (
        <div className="fixed right-6 top-6 z-[400] pointer-events-none">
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

export function CultivosPage() {
  return (
    <AppLayout activeNav="cultivos">
      <CultivosContent />
    </AppLayout>
  )
}
