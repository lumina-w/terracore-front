import { csvEscape } from '@/lib/csv'
import { detectBinaryFileKind, unsupportedFileTypeError } from '@/lib/fileValidation'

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
 * Shared spreadsheet limits - exact mirror of `backend/core/spreadsheet.py` in
 * `terracore-back` (`MAX_XLSX_BYTES`, `MAX_XLSX_UNPACKED_BYTES`, `MAX_IMPORT_ROWS`,
 * `MAX_IMPORT_COLUMNS`). Keep both files in sync whenever any of these numbers changes.
 */
/** Largest workbook accepted (compressed, as uploaded). */
export const MAX_XLSX_BYTES = 5 * 1024 * 1024
/** Largest size the workbook may have once unzipped: stops zip bombs. */
export const MAX_XLSX_UNPACKED_BYTES = 50 * 1024 * 1024
/** Most data rows read from a sheet (header excluded). */
export const MAX_XLSX_ROWS = 5000
/** Most columns read from a sheet. */
export const MAX_XLSX_COLUMNS = 50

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
  if (detectBinaryFileKind(bytes) !== null) return 'binary'
  // A text file has no NUL bytes (UTF-16 aside, which the CSV parsers never supported).
  const probe = bytes.subarray(0, 8192)
  return probe.includes(0) ? 'binary' : 'csv'
}

const fail = (error: string): ImportFileResult => ({ ok: false, error })

function cellToText(v: unknown): string {
  if (v == null) return ''
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  // A workbook stores its numbers with a dot whatever the sheet shows; the import reads
  // the comma, so a decimal comes out as "445,5", the way the CSV writes it.
  if (typeof v === 'number') return String(Number(v.toFixed(6))).replace('.', ',')
  return String(v).trim()
}

/** Turns the first sheet of a workbook into CSV text. */
async function xlsxToCsv(buffer: ArrayBuffer): Promise<ImportFileResult> {
  // Loaded on demand: the library only weighs on the screens that import a workbook.
  const { default: readXlsxFile } = await import('read-excel-file/browser')
  let sheets
  try {
    sheets = await readXlsxFile(buffer)
  } catch {
    return fail('No pudimos leer el archivo de Excel. Revisa que no esté dañado o protegido.')
  }
  const data = sheets[0]?.data ?? []
  if (data.length > MAX_XLSX_ROWS + 1) {
    return fail(
      `El archivo tiene más de ${MAX_XLSX_ROWS} filas. Divídelo en varios archivos e impórtalos por separado.`,
    )
  }
  const lines = data.map((row) => {
    const cells = row.slice(0, MAX_XLSX_COLUMNS).map(cellToText)
    while (cells.length && cells[cells.length - 1] === '') cells.pop()
    return cells.map(csvEscape).join(',')
  })
  return { ok: true, text: lines.join('\n') }
}

/** The file's bytes, reporting the fraction read (0 to 1) as the browser delivers them. */
function readBytes(file: File, onProgress?: (fraction: number) => void): Promise<ArrayBuffer> {
  if (!onProgress || typeof FileReader === 'undefined') return file.arrayBuffer()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total)
    }
    reader.onload = () => {
      onProgress(1)
      resolve(reader.result as ArrayBuffer)
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(file)
  })
}

const SPREADSHEET_ALLOWED_LABEL = 'CSV o Excel (.xlsx)'

function hasDisallowedSpreadsheetExtension(filename: string): boolean {
  const dot = filename.lastIndexOf('.')
  if (dot <= 0) return false
  const ext = filename.slice(dot + 1).toLowerCase()
  return ext !== 'csv' && ext !== 'xlsx'
}

/** Reads an uploaded import file as CSV text. Never throws: failures come back as `ok: false`. */
export async function readImportFile(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<ImportFileResult> {
  let buffer: ArrayBuffer
  try {
    buffer = await readBytes(file, onProgress)
  } catch {
    return fail('No pudimos leer el archivo. Intenta de nuevo.')
  }
  const bytes = new Uint8Array(buffer)
  const kind = detectImportFileKind(bytes)
  switch (kind) {
    case 'xls':
      return fail(
        'No se permite ese tipo de archivo (.xls, Excel 97-2003), solo CSV o Excel (.xlsx).',
      )
    case 'xlsm':
      return fail('No se permite ese tipo de archivo (con macros .xlsm), solo CSV o Excel (.xlsx).')
    case 'binary':
      return fail(unsupportedFileTypeError(SPREADSHEET_ALLOWED_LABEL))
    case 'xlsx': {
      if (bytes.length > MAX_XLSX_BYTES) {
        return fail(`El archivo de Excel supera ${MAX_XLSX_BYTES / (1024 * 1024)} MB.`)
      }
      const unpacked = zipUnpackedSize(bytes)
      if (unpacked === null || unpacked > MAX_XLSX_UNPACKED_BYTES) {
        return fail('El archivo de Excel está dañado o es demasiado grande.')
      }
      return xlsxToCsv(buffer)
    }
    default:
      if (hasDisallowedSpreadsheetExtension(file.name)) {
        return fail(unsupportedFileTypeError(SPREADSHEET_ALLOWED_LABEL))
      }
      return { ok: true, text: new TextDecoder('utf-8').decode(bytes) }
  }
}
