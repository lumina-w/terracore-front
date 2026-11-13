import { csvEscape } from './csv'
import { readStatusCache } from './statusCache'

/**
 * Reads the file picked in an import modal and hands back CSV text, whatever the
 * file is. A CSV is read as text; an Excel workbook (.xlsx) is turned into the
 * same CSV text from its first sheet, so every module keeps one parser and one set
 * of row rules (required columns, formats, repeated codes) for both formats.
 *
 * The type is decided by the bytes of the file, never by its name or MIME type:
 * a renamed file does not get through. Only `.xlsx` is accepted. `.xls` (binary
 * format of Excel 97-2003) and `.xlsm` (workbook with macros) are refused, and
 * formulas are never evaluated: the library reads the value Excel saved.
 */

/**
 * The four caps below are the backend's (`core/spreadsheet.py` in
 * `terracore-back`), which publishes them in `GET /billing/status/` as
 * `import_limits`. `importLimits()` reads them from the saved status, so a cap
 * changes in one place. These constants are only the fallback for a status
 * saved before the field existed, or for a device with no status yet.
 */

/** Largest workbook accepted (compressed, as uploaded). */
export const MAX_XLSX_BYTES = 5 * 1024 * 1024
/** Largest size the workbook may have once unzipped: stops zip bombs. */
export const MAX_XLSX_UNPACKED_BYTES = 50 * 1024 * 1024
/** Most data rows read from a sheet (header excluded). */
export const MAX_XLSX_ROWS = 5000
/** Most columns read from a sheet. */
export const MAX_XLSX_COLUMNS = 50

export interface ImportLimits {
  maxFileBytes: number
  maxUnpackedBytes: number
  maxRows: number
  maxColumns: number
}

const FALLBACK_LIMITS: ImportLimits = {
  maxFileBytes: MAX_XLSX_BYTES,
  maxUnpackedBytes: MAX_XLSX_UNPACKED_BYTES,
  maxRows: MAX_XLSX_ROWS,
  maxColumns: MAX_XLSX_COLUMNS,
}

/** A cap the server sent is used only when it is a whole number above zero. */
function cap(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback
}

/**
 * The caps an Excel import is held to: the ones the server published with the
 * billing status, each falling back to the constant above when it is missing
 * or not a usable number. Read on every import, so a new status applies at once.
 */
export function importLimits(): ImportLimits {
  const published = readStatusCache<{ import_limits?: Record<string, unknown> }>()?.import_limits
  if (!published || typeof published !== 'object') return FALLBACK_LIMITS
  return {
    maxFileBytes: cap(published.max_file_bytes, FALLBACK_LIMITS.maxFileBytes),
    maxUnpackedBytes: cap(published.max_unpacked_bytes, FALLBACK_LIMITS.maxUnpackedBytes),
    maxRows: cap(published.max_rows, FALLBACK_LIMITS.maxRows),
    maxColumns: cap(published.max_columns, FALLBACK_LIMITS.maxColumns),
  }
}

/** A size in bytes as the megabytes shown in a message: 5 MB, 2.5 MB. */
function megabytes(bytes: number): string {
  return String(Math.round((bytes / (1024 * 1024)) * 10) / 10)
}

export type ImportFileKind = 'xlsx' | 'xls' | 'xlsm' | 'csv' | 'binary'

export type ImportFileResult = { ok: true; text: string } | { ok: false; error: string }

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]

const startsWith = (bytes: Uint8Array, magic: number[]) => magic.every((b, i) => bytes[i] === b)

/** Looks for an ASCII name inside the zip headers (entry names are stored uncompressed). */
function zipHasEntry(bytes: Uint8Array, name: string): boolean {
  const needle = Array.from(name).map((c) => c.charCodeAt(0))
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer
    return true
  }
  return false
}

/**
 * Sum of the unzipped sizes the zip declares in its central directory, or null
 * when the directory cannot be read (a corrupt or truncated file).
 */
function zipUnpackedSize(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const minEocd = Math.max(0, bytes.length - 22 - 0xffff)
  for (let i = bytes.length - 22; i >= minEocd; i--) {
    if (view.getUint32(i, true) !== 0x06054b50) continue
    const entries = view.getUint16(i + 10, true)
    let p = view.getUint32(i + 16, true)
    let total = 0
    for (let n = 0; n < entries; n++) {
      if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) return null
      total += view.getUint32(p + 24, true)
      p +=
        46 +
        view.getUint16(p + 28, true) +
        view.getUint16(p + 30, true) +
        view.getUint16(p + 32, true)
    }
    return total
  }
  return null
}

/** What the bytes say the file is (the name and MIME type play no part). */
export function detectImportFileKind(bytes: Uint8Array): ImportFileKind {
  if (startsWith(bytes, OLE_MAGIC)) return 'xls'
  if (startsWith(bytes, ZIP_MAGIC)) {
    return zipHasEntry(bytes, 'vbaProject.bin') ? 'xlsm' : 'xlsx'
  }
  // A text file has no NUL bytes (UTF-16 aside, which the CSV parsers never supported).
  const probe = bytes.subarray(0, 8192)
  return probe.includes(0) ? 'binary' : 'csv'
}

const fail = (error: string): ImportFileResult => ({ ok: false, error })

function cellToText(v: unknown): string {
  if (v == null) return ''
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v).trim()
}

/** Turns the first sheet of a workbook into CSV text. */
async function xlsxToCsv(buffer: ArrayBuffer, limits: ImportLimits): Promise<ImportFileResult> {
  // Loaded on demand: the library only weighs on the screens that import a workbook.
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  let sheets
  try {
    sheets = await readXlsxFile(buffer)
  } catch {
    return fail('No pudimos leer el archivo de Excel. Revisa que no esté dañado o protegido.')
  }
  const data = sheets[0]?.data ?? []
  if (data.length > limits.maxRows + 1) {
    return fail(
      `El archivo tiene más de ${limits.maxRows} filas. Divídelo en varios archivos e impórtalos por separado.`,
    )
  }
  const lines = data.map((row) => {
    const cells = row.slice(0, limits.maxColumns).map(cellToText)
    while (cells.length && cells[cells.length - 1] === '') cells.pop()
    return cells.map(csvEscape).join(',')
  })
  return { ok: true, text: lines.join('\n') }
}

/** Reads an uploaded import file as CSV text. Never throws: failures come back as `ok: false`. */
export async function readImportFile(file: File): Promise<ImportFileResult> {
  let buffer: ArrayBuffer
  try {
    buffer = await file.arrayBuffer()
  } catch {
    return fail('No pudimos leer el archivo. Intenta de nuevo.')
  }
  const bytes = new Uint8Array(buffer)
  const kind = detectImportFileKind(bytes)
  switch (kind) {
    case 'xls':
      return fail('El formato .xls (Excel 97-2003) no se admite. Guárdalo como .xlsx o .csv.')
    case 'xlsm':
      return fail('Los libros con macros (.xlsm) no se admiten. Guárdalo como .xlsx o .csv.')
    case 'binary':
      return fail('El archivo no es un CSV ni un libro de Excel (.xlsx).')
    case 'xlsx': {
      const limits = importLimits()
      if (bytes.length > limits.maxFileBytes) {
        return fail(`El archivo de Excel supera ${megabytes(limits.maxFileBytes)} MB.`)
      }
      const unpacked = zipUnpackedSize(bytes)
      if (unpacked === null || unpacked > limits.maxUnpackedBytes) {
        return fail('El archivo de Excel está dañado o es demasiado grande.')
      }
      return xlsxToCsv(buffer, limits)
    }
    default:
      return { ok: true, text: new TextDecoder('utf-8').decode(bytes) }
  }
}
