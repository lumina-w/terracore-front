/** Quotes a cell when it holds a comma, a quote or a line break. */
export function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Saves `content` as a CSV file through a temporary link. */
export function triggerDownload(filename: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Splits CSV text into rows of cells. Cells may be quoted (a comma, a quote or a
 * line break inside them survives), and rows with no content are dropped.
 */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') {
      cur.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      cur.push(field)
      rows.push(cur)
      cur = []
      field = ''
    } else field += c
  }
  if (field.length || cur.length) {
    cur.push(field)
    rows.push(cur)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

/** One line of an uploaded CSV once checked: what to show in the preview and what to send. */
export interface CsvPreviewRow<T> {
  /** Line number in the file (the header is line 1). */
  line: number
  ok: boolean
  /** Why the row cannot be imported; empty when `ok`. */
  error: string
  /** Values to show in the preview, in the order of the module's columns. */
  cells: string[]
  /**
   * Small text under a cell, by the same index: the code of a record linked by name
   * (Animales "Lola" shows BOV-001 under it). Empty or missing for the rest.
   */
  hints?: string[]
  /** What is sent to the server; only set when `ok`. */
  data?: T
}

export interface CsvParseResult<T> {
  rows: CsvPreviewRow<T>[]
  /** Problems with the file as a whole (empty, missing columns). */
  errors: string[]
}
