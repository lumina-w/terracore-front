import React, { useRef, useState } from 'react'
import { ModalShell } from '@/components/molecules/modal-shell'
import { Notice } from '@/components/molecules/notice'
import { toneChip } from '@/components/molecules/tones'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { TextAction } from '@/components/ui/text-action'
import { csvEscape, triggerDownload, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { readImportFile } from '@/lib/importFile'
import { cn } from '@/lib/utils'

/** One row of the "especificaciones de columnas" table. */
export interface CsvSpec {
  col: string
  required: boolean
  kind: 'free' | 'exact'
  desc: string
  ex: string
  note: React.ReactNode | null
}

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
  /** What the columns are; the "Descargar plantilla" link follows it. */
  subtitle: React.ReactNode
  /** Preview columns, in the order of `CsvPreviewRow.cells`. */
  headers: readonly string[]
  specs: CsvSpec[]
  template: string
  templateFilename: string
  /** Base name of the error report ("cultivos-errores" -> cultivos-errores-2026-01-01.csv). */
  errorsFilename: string
  parse: (text: string) => CsvParseResult<T>
  /** Receives only the valid rows. Return `VALIDATION_FAILED` to show the server's per-row errors. */
  onImport: (rows: T[]) => Promise<CsvImportOutcome>
  onCancel: () => void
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
  template,
  templateFilename,
  errorsFilename,
  parse,
  onImport,
  onCancel,
}: CsvImportModalProps<T>) {
  const [stage, setStage] = useState<'drop' | 'preview'>('drop')
  const [parsed, setParsed] = useState<(CsvParseResult<T> & { filename: string }) | null>(null)
  const [drag, setDrag] = useState(false)
  const [importing, setImporting] = useState(false)
  const [backendErrors, setBackendErrors] = useState<Extract<
    CsvImportOutcome,
    { status: 'VALIDATION_FAILED' }
  > | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [specsOpen, setSpecsOpen] = useState(false)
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
    try {
      const result = await onImport(valid.map((r) => r.data as T))
      if (result.status === 'VALIDATION_FAILED') setBackendErrors(result)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImporting(false)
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

  const handleFile = (file: File) => {
    setBackendErrors(null)
    setImportError(null)
    void readImportFile(file).then((res) => {
      setParsed({
        filename: file.name,
        ...(res.ok ? parse(res.text) : { rows: [], errors: [res.error] }),
      })
      setPage(1)
      setOnlyErrors(false)
      setStage('preview')
    })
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
      icon="arrow-down"
      size="xl"
      fullScreen
      title={title}
      onClose={onCancel}
      subtitle={
        <>
          {subtitle}{' '}
          <TextAction
            icon={<Icon name="download" size={14} />}
            onClick={() => triggerDownload(templateFilename, template)}
          >
            Descargar plantilla
          </TextAction>
        </>
      }
      footer={
        <>
          {backendErrors && (
            <Button
              variant="secondary"
              iconLeft={<Icon name="download" size={16} />}
              onClick={downloadServerErrors}
            >
              Descargar CSV de errores
            </Button>
          )}
          <Button variant="secondary" iconLeft={<Icon name="x" size={16} />} onClick={onCancel}>
            {backendErrors ? 'Cerrar' : 'Cancelar'}
          </Button>
          {stage === 'preview' && parsed && valid.length > 0 && (
            <Button
              variant="primary"
              iconLeft={<Icon name="arrow-down" size={16} />}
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
      <TextAction
        onClick={() => setSpecsOpen((v) => !v)}
        icon={
          <Icon
            name="chevron-right"
            size={14}
            className={cn('transition-transform duration-200', specsOpen && 'rotate-90')}
          />
        }
      >
        Ver especificaciones de columnas
      </TextAction>
      <div
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-in-out',
          specsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden">
          <div className="mt-2 mb-4 border border-border rounded-xl overflow-hidden overflow-x-auto text-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-background border-b border-border">
                  <th className={TH}>
                    Columna <span className="text-accent font-bold">*</span> oblig.
                  </th>
                  <th className={TH}>Tipo</th>
                  <th className={TH}>Descripción · Ejemplo</th>
                  <th className={TH}>Regla / Restricción</th>
                </tr>
              </thead>
              <tbody>
                {specs.map(({ col, required, kind, desc, ex, note }) => (
                  <tr key={col} className="border-b border-muted last:border-0">
                    <td className="px-3 py-2 font-semibold text-foreground whitespace-nowrap">
                      {col}
                      {required && <span className="ml-0.5 font-bold text-accent">*</span>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <Badge tone={kind === 'free' ? 'info' : 'warning'} dot={false}>
                        {kind === 'free' ? 'texto libre' : 'formato específico'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {desc} · ej: <span className="font-mono text-foreground">{ex}</span>
                    </td>
                    <td className="px-3 py-2">
                      {note ? (
                        <span className="text-accent-700 font-medium">{note}</span>
                      ) : (
                        <span className="text-muted-foreground/50 italic">Sin restricciones</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mb-1 text-xs font-semibold text-foreground">Ejemplo de archivo</p>
          <pre className="mb-4 overflow-x-auto rounded-lg border border-border bg-background px-3 py-2 font-mono text-2xs leading-relaxed text-foreground">
            {template}
          </pre>
        </div>
      </div>

      {stage === 'drop' && (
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
            if (f) handleFile(f)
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
            <Icon name="arrow-down" size={22} />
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
              if (f) handleFile(f)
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
                                    {c || (i === r.cells.length - 1 ? '—' : '')}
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
