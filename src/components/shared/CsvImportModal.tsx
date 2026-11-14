import { ModalCloseButton } from '@/components/molecules/modal-close'
import React, { useEffect, useRef, useState } from 'react'
import { ImportSpecTable, RequiredLegend } from './ImportSpecTable'
import type { ImportColumnSpec } from './importSpec'
import { buildImportSpecs, requiredSummary, type SharedImportColumns } from './importCommon'
import { ModalShell } from '@/components/molecules/modal-shell'
import { Notice } from '@/components/molecules/notice'
import { toneChip } from '@/components/molecules/tones'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { csvEscape, triggerDownload, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { readImportFile } from '@/lib/importFile'
import { withImportProgress } from '@/lib/offlineImport'
import { cn } from '@/lib/utils'
import { TextAction } from '@/components/ui/text-action'
import { ImportAnimation } from './ImportAnimation'

export type { SharedImportColumns } from './importCommon'

/** One row of the "especificaciones de columnas" table. */
export type CsvSpec = ImportColumnSpec

export type CsvImportOutcome =
  | { status: 'OK' }
  | {
      status: 'VALIDATION_FAILED'
      error_count: number
      /** 1-based positions in the list of rows that was sent. */
      error_rows: number[]
      errors: { row: number; fields: Record<string, string[]> }[]
    }

interface CsvImportModalProps<T> {
  /** "Importar cultivos desde CSV o Excel". */
  title: string
  /** What the module adds under the shared summary of required columns. */
  subtitle?: React.ReactNode
  /** Preview columns, in the order of `CsvPreviewRow.cells`. */
  headers: readonly string[]
  /** The module's own columns; the shared ones come from `shared`. */
  specs: CsvSpec[]
  shared?: SharedImportColumns
  /** Order of the spec table; defaults to the template's, then the preview's columns. */
  columns?: readonly string[]
  /** Base name of the error report ("cultivos-errores" -> cultivos-errores-2026-01-01.csv). */
  errorsFilename: string
  parse: (text: string) => CsvParseResult<T>
  /** Receives only the valid rows. Return `VALIDATION_FAILED` to show the server's per-row errors. */
  onImport: (rows: T[]) => Promise<CsvImportOutcome>
  onCancel: () => void
  /** "Descargar plantilla": the columns in the order of the module's table plus example rows. */
  template?: { filename: string; headers: readonly string[]; rows: readonly (readonly string[])[] }
  /** Runs once when the modal opens (e.g. a sync so the Sede column sees fresh facilities). */
  onOpen?: () => void
}

/** What the modal is doing right now, shown live under the column rules. */
export type ImportPhase =
  | { kind: 'reading'; fraction: number }
  | { kind: 'validating'; rows: number }
  | { kind: 'importing'; total: number; done: number | null }

/** A live bar: the share read, the rows checked, or the rows saved (offline only counts them). */
export function ImportProgressBar({ phase }: { phase: ImportPhase }) {
  const plural = (n: number) => `${n} ${n === 1 ? 'fila' : 'filas'}`
  let label: string
  let fraction: number | null
  if (phase.kind === 'reading') {
    fraction = phase.fraction
    label = `Leyendo archivo… ${Math.round(phase.fraction * 100)}%`
  } else if (phase.kind === 'validating') {
    fraction = null
    label = `Validando ${plural(phase.rows)}…`
  } else if (phase.done === null) {
    fraction = null
    label = `Enviando ${plural(phase.total)} al servidor…`
  } else {
    fraction = phase.total > 0 ? phase.done / phase.total : 1
    label = `Guardando en este dispositivo: ${phase.done} de ${plural(phase.total)}`
  }
  return (
    <div className="my-3.5 flex flex-col gap-1.5" aria-live="polite">
      <p className="m-0 text-xs font-semibold text-foreground">{label}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}
        className="h-2 w-full overflow-hidden rounded-pill bg-muted"
      >
        <div
          className={cn(
            'h-full rounded-pill bg-primary transition-[width] duration-200',
            fraction === null && 'animate-pulse',
          )}
          style={{ width: `${fraction === null ? 100 : Math.round(fraction * 100)}%` }}
        />
      </div>
    </div>
  )
}

const IMPORT_PAGE_SIZE = 25
const TH =
  'text-left px-2.5 py-2 text-2xs font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap'

function getPageTabs(current: number, total: number): (number | '...')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const tabs: (number | '...')[] = [1]
  if (current - 1 > 2) tabs.push('...')
  for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) tabs.push(p)
  if (current + 1 < total - 1) tabs.push('...')
  tabs.push(total)
  return tabs
}

/**
 * The CSV import flow of the inventory modules, in two steps: pick a file, then
 * see every row checked (valid and with errors) in a paged preview and import the
 * valid ones. If the server still rejects rows it answers with its per-row errors,
 * shown in place of the preview. On success the page closes the modal.
 */
export function CsvImportModal<T>({
  title,
  subtitle,
  headers,
  specs,
  errorsFilename,
  parse,
  onImport,
  onCancel,
  template,
  onOpen,
  shared,
  columns,
}: CsvImportModalProps<T>) {
  const order = columns ?? template?.headers ?? headers
  const allSpecs = buildImportSpecs(order, specs, shared)
  useEffect(() => {
    onOpen?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<(CsvParseResult<T> & { filename: string }) | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
  const [phase, setPhase] = useState<ImportPhase | null>(null)
  const [backendErrors, setBackendErrors] = useState<Extract<
    CsvImportOutcome,
    { status: 'VALIDATION_FAILED' }
  > | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const rows = parsed?.rows ?? []
  const valid = rows.filter((r) => r.ok)
  const invalid = rows.filter((r) => !r.ok)
  /** The server counts rows in what was sent (valid ones only); the user thinks in file lines. */
  const lineOf = (serverRow: number) => valid[serverRow - 1]?.line ?? serverRow

  const handleImport = async () => {
    if (valid.length === 0) return
    setImporting(true)
    setImportError(null)
    setPhase({ kind: 'importing', total: valid.length, done: null })
    try {
      const result = await withImportProgress(
        (done, total) => setPhase({ kind: 'importing', total, done }),
        () => onImport(valid.map((r) => r.data as T)),
      )
      if (result.status === 'VALIDATION_FAILED') setBackendErrors(result)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImporting(false)
      setPhase(null)
    }
  }

  const today = () => new Date().toISOString().slice(0, 10)

  const downloadServerErrors = () => {
    if (!backendErrors) return
    const lines = ['Fila,Campo,Razón']
    backendErrors.errors.forEach((e) => {
      Object.entries(e.fields).forEach(([field, msgs]) => {
        lines.push(`${lineOf(e.row)},${csvEscape(field)},${csvEscape(msgs.join('; '))}`)
      })
    })
    triggerDownload(`${errorsFilename}-${today()}.csv`, lines.join('\n'))
  }

  const handleFile = async (file: File) => {
    setBackendErrors(null)
    setImportError(null)
    setPhase({ kind: 'reading', fraction: 0 })
    const res = await readImportFile(file, (fraction) => setPhase({ kind: 'reading', fraction }))
    let result: CsvParseResult<T>
    if (res.ok) {
      const lines = res.text.split(/\r?\n/).filter((l) => l.trim() !== '').length
      setPhase({ kind: 'validating', rows: Math.max(0, lines - 1) })
      // Let the bar paint before the parser holds the main thread.
      await new Promise((r) => setTimeout(r, 0))
      result = parse(res.text)
    } else {
      result = { rows: [], errors: [res.error] }
    }
    setParsed({ filename: file.name, ...result })
    setPhase(null)
    setPage(1)
    setOnlyErrors(false)
    setStage('preview')
  }

  const pager = (filteredCount: number) => {
    const totalPages = Math.max(1, Math.ceil(filteredCount / IMPORT_PAGE_SIZE))
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
        <p className="text-xs text-muted-foreground">
          Página {page} de {totalPages} ({filteredCount} {filteredCount === 1 ? 'fila' : 'filas'})
        </p>
        {totalPages > 1 && (
          <div className="flex flex-wrap gap-1">
            {getPageTabs(page, totalPages).map((tab, i) =>
              tab === '...' ? (
                <span key={`el-${i}`} className="px-1 py-1 text-xs text-muted-foreground">
                  …
                </span>
              ) : (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPage(tab as number)}
                  className={cn(
                    'size-8 rounded-md text-sm font-semibold tabular-nums cursor-pointer transition-colors duration-[120ms]',
                    tab === page
                      ? 'bg-primary text-white'
                      : 'border border-border bg-white text-foreground hover:bg-muted',
                  )}
                >
                  {tab}
                </button>
              ),
            )}
          </div>
        )}
      </div>
    )
  }

  const onlyErrorsCheck = (count: number) => (
    <Checkbox
      size="sm"
      className="mb-2.5"
      checked={onlyErrors}
      onCheckedChange={(v) => {
        setOnlyErrors(v)
        setPage(1)
      }}
      label={<span className="text-xs text-muted-foreground">Solo errores ({count})</span>}
    />
  )

  return (
    <ModalShell
      icon="file-up"
      size="xl"
      fullScreen
      title={title}
      onClose={onCancel}
      subtitle={
        <>
          <span className="flex flex-col gap-2 pt-1">
            {/* A module still on its own subtitle says this itself. */}
            {shared && <span>{requiredSummary(allSpecs)}</span>}
            {shared?.facility && (
              <span>
                Sede: nombre exacto de una sede registrada. Si dejas este campo vacío se usará la
                sede activa, pero si tienes más de una sede debes llenarlo.
              </span>
            )}
            {subtitle && <span>{subtitle}</span>}
          </span>
          <RequiredLegend />
          {template && (
            <TextAction
              className="mt-1 text-xs"
              icon={<Icon name="file-down" size={13} />}
              onClick={() =>
                triggerDownload(
                  template.filename,
                  [template.headers, ...template.rows]
                    .map((r) => r.map(csvEscape).join(','))
                    .join('\n'),
                )
              }
            >
              Descargar plantilla
            </TextAction>
          )}
        </>
      }
      footer={
        <>
          <ModalCloseButton onClick={onCancel} />
          {backendErrors && (
            <Button
              variant="outline"
              iconLeft={<Icon name="download" size={16} />}
              onClick={downloadServerErrors}
            >
              Descargar errores
            </Button>
          )}
          {stage === 'preview' && parsed && valid.length > 0 && (
            <Button
              variant="primary"
              iconLeft={<Icon name="file-up" size={16} />}
              disabled={!!backendErrors || importing}
              title={backendErrors ? 'Corrige los errores para continuar' : undefined}
              onClick={handleImport}
            >
              {importing
                ? 'Importando…'
                : `Importar ${valid.length} ${valid.length === 1 ? 'fila' : 'filas'}`}
            </Button>
          )}
        </>
      }
    >
      <ImportSpecTable specs={allSpecs} />

      {phase && <ImportProgressBar phase={phase} />}
      {phase?.kind === 'importing' && (
        <ImportAnimation
          labels={valid.map((r) => r.cells.filter(Boolean).slice(0, 2).join(' · '))}
          realDone={phase.done}
        />
      )}

      {stage === 'drop' && !phase && (
        <div
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            const f = e.dataTransfer.files?.[0]
            if (f) void handleFile(f)
          }}
          className={cn(
            'border-[1.5px] border-dashed rounded-xl py-10 px-5 text-center cursor-pointer',
            'transition-[border-color,background-color] duration-[120ms]',
            drag
              ? 'border-primary bg-primary-50'
              : 'border-border bg-background hover:border-primary hover:bg-primary-50',
          )}
        >
          <span
            className={cn(
              'mx-auto mb-3 flex size-12 items-center justify-center rounded-xl',
              toneChip.primary,
            )}
          >
            <Icon name="file-up" size={22} />
          </span>
          <p className="font-semibold text-md mb-0.5">Arrastra tu CSV o Excel aquí</p>
          <p className="text-sm text-muted-foreground">
            o <span className="text-accent font-semibold">selecciona un archivo</span> desde tu
            equipo
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            data-testid="csv-file-input"
            className="hidden"
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleFile(f)
            }}
          />
        </div>
      )}

      {stage === 'preview' && parsed && (
        <>
          {importError && (
            <Notice
              tone="error"
              icon={<Icon name="circle-alert" size={16} className="shrink-0" />}
              className="mb-3.5"
            >
              {importError}
            </Notice>
          )}
          {backendErrors ? (
            <>
              <Notice
                tone="error"
                icon={<Icon name="circle-x" size={16} className="shrink-0" />}
                className="mb-3.5"
              >
                <span className="block font-semibold">
                  El archivo contiene {backendErrors.error_count}{' '}
                  {backendErrors.error_count === 1 ? 'error' : 'errores'}
                </span>
                <span className="block text-xs">
                  Filas afectadas:{' '}
                  <span className="font-mono">
                    {backendErrors.error_rows.map(lineOf).join(', ')}
                  </span>
                </span>
              </Notice>
              <p className="text-xs font-semibold text-foreground mb-2">Errores encontrados:</p>
              <div className="border border-border rounded-xl overflow-hidden overflow-x-auto max-h-64">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-background border-b border-border">
                      <th className={TH}>Fila</th>
                      <th className={TH}>Campo</th>
                      <th className={TH}>Razón del error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backendErrors.errors.flatMap((e, ei) =>
                      Object.entries(e.fields).map(([field, msgs]) => (
                        <tr
                          key={`${ei}-${field}`}
                          className="border-b border-muted last:border-0 bg-destructive-100 text-destructive-900"
                        >
                          <td className="px-2.5 py-1.5 tabular-nums font-semibold">
                            {lineOf(e.row)}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono">{field}</td>
                          <td className="px-2.5 py-1.5">{msgs.join('; ')}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <Notice
                tone="brand"
                icon={<Icon name="file-text" size={16} className="shrink-0" />}
                className="mb-3.5 text-xs"
              >
                Archivo: <strong>{parsed.filename}</strong> · <strong>{valid.length}</strong> filas
                listas · <strong>{invalid.length}</strong> con errores
                {parsed.errors.map((err, i) => (
                  <span key={i} className="mt-1 flex items-center gap-1 text-destructive-900">
                    <Icon name="alert-triangle" size={12} />
                    {err}
                  </span>
                ))}
              </Notice>
              {invalid.length > 0 && onlyErrorsCheck(invalid.length)}
              {rows.length > 0 &&
                (() => {
                  // Valid rows first, then the ones with errors: same order as Animales.
                  const ordered: CsvPreviewRow<T>[] = [...valid, ...invalid]
                  const filtered = onlyErrors ? ordered.filter((r) => !r.ok) : ordered
                  const pageRows = filtered.slice(
                    (page - 1) * IMPORT_PAGE_SIZE,
                    page * IMPORT_PAGE_SIZE,
                  )
                  return (
                    <>
                      <div className="border border-border rounded-xl overflow-hidden overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-background border-b border-border">
                              <th className={TH}>#</th>
                              <th className={TH}>Estado</th>
                              {headers.map((h) => (
                                <th key={h} className={TH}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((r) => (
                              <tr
                                key={r.line}
                                className={cn(
                                  'border-b border-muted last:border-0',
                                  !r.ok && 'bg-destructive-100 text-destructive-900',
                                )}
                              >
                                <td className="px-2.5 py-1.5 tabular-nums text-muted-foreground">
                                  {r.line}
                                </td>
                                <td className="px-2.5 py-1.5 max-w-xs">
                                  {r.ok ? (
                                    <Badge tone="success" dot={false}>
                                      <Icon name="check" size={12} />
                                      OK
                                    </Badge>
                                  ) : (
                                    <div>
                                      <Badge tone="error" dot={false}>
                                        <Icon name="x" size={12} />
                                        Error
                                      </Badge>
                                      <p className="text-2xs leading-snug mt-0.5 break-words">
                                        {r.error}
                                      </p>
                                    </div>
                                  )}
                                </td>
                                {r.cells.map((c, i) => (
                                  <td
                                    key={i}
                                    className={cn(
                                      'px-2.5 py-1.5',
                                      i === 0 && 'font-mono',
                                      i === r.cells.length - 1 && 'break-words',
                                    )}
                                  >
                                    {c || (i === r.cells.length - 1 ? '-' : '')}
                                    {r.hints?.[i] && (
                                      <span className="block font-mono text-2xs text-muted-foreground">
                                        {r.hints[i]}
                                      </span>
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {pager(filtered.length)}
                    </>
                  )
                })()}
            </>
          )}
        </>
      )}
    </ModalShell>
  )
}
