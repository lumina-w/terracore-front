import type { LoteProd, SupplyItem } from './types'
import { parseQuantityText } from '@/lib/quantity'
import type { Usuario } from '@/features/usuarios/types'
import { PRODUCT_TYPE_LABELS, matchProductType } from './produccionService'
import { isInCategoryGroup, type BackendBatch, type CategoryGroup } from './types'
import { showsAnimals, showsCrops, type OperationType } from '@/lib/operation'
import { DECIMAL_LIMITS, parseDecimalInput } from './numbers'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import { headerIndex, parseMoneyCell } from '@/components/shared/importCommon'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'

/** Columns of the exported CSV. `Lote` is the code the backend assigned. */
export const EXPORT_HEADERS = [
  'Lote',
  'Fecha',
  'Producto',
  'Cantidad',
  'Unidad',
  'Insumos',
  'Responsable',
  'Horas',
  'Costo',
  'PrecioVenta',
  'Notas',
]

/**
 * Columns of the import, in the order of the Producción table on screen (Fecha,
 * Producto, Cantidad, Responsable, Insumos, Horas, Sede, Notas). `Unidad` sits
 * next to `Cantidad`, whose cell shows it; `Costo` and `PrecioVenta` have no
 * column on the table and go at the end. There is no `Lote` (nor `ID`): the
 * backend generates the code and ignores one sent over REST, so asking for it
 * only made the user invent a value that was thrown away. A file exported from
 * this page still imports, since an extra `Lote` column is read past.
 *
 * `Sede` may be empty, like `Responsable`, `Insumos` and `Notas`: a blank cell
 * or a missing column both mean "use the facility on screen", same as Animales
 * (`resolveFacilityIdCSV`, `animalesService.ts`), except that with more than
 * one active facility the cell is required.
 */
export const IMPORT_HEADERS = [
  'Fecha',
  'Producto',
  'Cantidad',
  'Unidad',
  'Responsable',
  'Insumos',
  'Horas',
  'Sede',
  'Notas',
  'Costo',
  'PrecioVenta',
] as const

export type ImportHeader = (typeof IMPORT_HEADERS)[number]

type ExampleRow = Record<ImportHeader, string>

const toRow = (r: ExampleRow) => IMPORT_HEADERS.map((h) => r[h])

/** Example row of the livestock side (what an animal operation produces). */
const LIVESTOCK_EXAMPLE: ExampleRow = {
  Fecha: '2026-05-01',
  Producto: 'Leche',
  Cantidad: '180',
  Unidad: 'L',
  Responsable: 'ana@finca.co',
  Insumos: 'Concentrado 44 kg; Sal mineralizada 1,5 kg',
  Horas: '4,5',
  Sede: '',
  Notas: 'Ordeño matutino',
  Costo: '0',
  PrecioVenta: '3200',
}

/** Example row of the crop side (what a crop operation produces). */
const CROP_EXAMPLE: ExampleRow = {
  Fecha: '2026-05-03',
  Producto: 'Café',
  Cantidad: '350',
  Unidad: 'kg',
  Responsable: 'ana@finca.co',
  Insumos: 'Fertilizante 50 kg',
  Horas: '6',
  Sede: '',
  Notas: 'Cosecha del lote norte',
  Costo: '50000',
  PrecioVenta: '9500',
}

export const IMPORT_TEMPLATE_ROW = toRow(LIVESTOCK_EXAMPLE)

/** Position of a column in `IMPORT_HEADERS` (and in every example row). */
export const importCol = (h: ImportHeader) => IMPORT_HEADERS.indexOf(h)

/** Product types (backend values) that the CSV of an operation type accepts. */
export function productTypesForOperation(
  operationType: OperationType | null | undefined,
): BackendBatch['product_type'][] {
  const groups: CategoryGroup[] = []
  if (showsAnimals(operationType)) groups.push('ganaderia')
  if (showsCrops(operationType)) groups.push('cultivos')
  return (Object.keys(PRODUCT_TYPE_LABELS) as BackendBatch['product_type'][]).filter((t) =>
    groups.some((g) => isInCategoryGroup(t, g)),
  )
}

/**
 * Product labels the CSV spec lists for the tenant's operation type: livestock
 * only for `ganadera`, crops only for `agricola`, both for `mixta` (or while
 * the status is still unknown).
 */
export function productLabelsForOperation(
  operationType: OperationType | null | undefined,
): string[] {
  return productTypesForOperation(operationType).map((t) => PRODUCT_TYPE_LABELS[t])
}

/** Example rows for the template and the spec, by operation type. */
export function exampleRowsForOperation(
  operationType: OperationType | null | undefined,
): string[][] {
  const rows: string[][] = []
  if (showsAnimals(operationType)) rows.push(toRow(LIVESTOCK_EXAMPLE))
  if (showsCrops(operationType)) rows.push(toRow(CROP_EXAMPLE))
  return rows
}

/** Concrete examples for the Producto and Unidad rows of the spec. */
export function productExampleFor(operationType: OperationType | null | undefined): string {
  return exampleRowsForOperation(operationType)
    .map((r) => r[importCol('Producto')])
    .join(' / ')
}

export function templateForOperation(operationType: OperationType | null | undefined): string {
  const line = (r: string[]) => r.map((v) => (/[,"]/.test(v) ? `"${v}"` : v)).join(',')
  return [IMPORT_HEADERS.join(','), ...exampleRowsForOperation(operationType).map(line)].join('\n')
}

export function formatSupplies(supplies: SupplyItem[]): string {
  if (!supplies || supplies.length === 0) return '-'
  return supplies.map((s) => `${s.name} ${s.quantity} ${s.unit}`).join(', ')
}

function csvEscape(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * `resolveUser` turns the stored responsible (a user UUID) into the name shown
 * on screen. When the user is unknown the raw value is kept, so the column is
 * never emptied and the import can still resolve it.
 */
export function rowsToCSV(rows: LoteProd[], resolveUser: (uuid: string) => string | null) {
  const head = EXPORT_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.id,
        r.fecha,
        r.producto,
        r.cantidad,
        r.unidad,
        formatSupplies(r.suppliesUsed),
        r.responsable ? (resolveUser(r.responsable) ?? r.responsable) : '',
        r.horas != null ? r.horas : '',
        r.costo ?? '',
        r.sale_price ?? '',
        r.notas || '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}

/** Splits CSV text into rows of cells (the shared reader of every import). */
export const parseCSV = parseCsvText

function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/**
 * The user a CSV cell names: their id, their email, their name, or the
 * "Nombre - Cargo" label the form shows. Case and accents are ignored. Null
 * when nobody matches, or when the name is shared and it is unclear who.
 */
export function resolveUserRef(value: string, users: Usuario[]): Usuario | null {
  const key = normalizeText(value)
  if (!key) return null
  const byId = users.find((u) => u._uuid === value.trim())
  if (byId) return byId
  const byEmail = users.find((u) => u.correo && normalizeText(u.correo) === key)
  if (byEmail) return byEmail
  const byName = users.filter(
    (u) =>
      normalizeText(u.nombre) === key ||
      (u.position && normalizeText(`${u.nombre} - ${u.position}`) === key),
  )
  return byName.length === 1 ? byName[0] : null
}

/**
 * The `Insumos` cell: items separated by `;` (or by `, ` as the export writes
 * them), each one `Nombre cantidad unidad`, e.g. `Concentrado 44 kg; Sal 1,5 kg`.
 * A comma with no space after it stays a decimal comma. Empty, `-` or `-` is no
 * supplies. The lines are descriptive history: an import never discounts stock.
 */
export function parseSuppliesCell(
  cell: string,
): { items: SupplyItem[]; error: null } | { items: null; error: string } {
  const text = cell.trim()
  if (!text || text === '-' || text === '-') return { items: [], error: null }
  const items: SupplyItem[] = []
  for (const part of text.split(/\s*;\s*|,\s+/)) {
    if (!part.trim()) continue
    const m = part.trim().match(/^(.+?)\s+(\d[\d.,]*)\s*(\S+)?$/)
    const quantity = m ? parseQuantityText(m[2]) : null
    if (!m || quantity === null || quantity <= 0) {
      return {
        items: null,
        error: `Insumos: "${part.trim()}" debe tener la forma Nombre cantidad unidad, por ejemplo Concentrado 44 kg`,
      }
    }
    items.push({ name: m[1].trim(), quantity, unit: (m[3] ?? '').trim() || 'unidad' })
  }
  return { items, error: null }
}

export type ImportRowError = LoteProd & { _ok: false; _error: string; _line: number }

export type ParsedImport = {
  valid: LoteProd[]
  invalid: ImportRowError[]
  errors: string[]
}

/** A facility as the Sede column reads it; `is_active: false` does not count as "several". */
export type ImportFacility = { id: string; name: string; is_active?: boolean }

const REQUIRED_COLUMNS: ImportHeader[] = [
  'Fecha',
  'Producto',
  'Cantidad',
  'Unidad',
  'Horas',
  'Costo',
  'PrecioVenta',
]

/** Most characters a Notas cell takes, as the shared `notesSpec` rule says. */
export const NOTES_MAX = 500

/**
 * Whether the parser requires this column of the file (`Fecha`, `PrecioVenta`...):
 * the spec table of the import modal reads it from here, so it cannot drift
 * from `parseProduccionRows`.
 */
export function isRequiredImportColumn(col: string): boolean {
  return REQUIRED_COLUMNS.some((k) => headerIndex([k], col) === 0)
}

/** PrecioVenta reads "0 if it is not sold", not "0 if it had no cost". */
function moneyCell(raw: string, label: 'Costo' | 'PrecioVenta'): number | string {
  const res = parseMoneyCell(
    raw,
    label,
    label === 'PrecioVenta' ? 'Escribe 0 si no se vende' : undefined,
  )
  if ('error' in res) return res.error
  if (res.value > DECIMAL_LIMITS.money) return `Columna ${label}: "${raw.trim()}" es demasiado alto`
  return res.value
}

/**
 * Validates the rows of a production CSV (header first) into batches ready for
 * `importLotes`, one preview row per file line with its cells in `IMPORT_HEADERS`
 * order. `responsable` comes out as a user UUID, which is what the backend's
 * `responsible` field takes, or empty when the cell was empty.
 *
 * Headers are matched by `headerIndex` (no case, accents, spaces or
 * underscores: `Precio_venta` reads as `PrecioVenta`); extra columns such as
 * the `Lote` of an exported file are read past.
 *
 * Sede follows Animales: the registered name (`resolveFacilityIdCSV`), empty
 * for the active facility, and required once there is more than one active
 * facility. `row.facility` stays `undefined` when the cell is blank or the
 * column is absent, so the caller (the page) stamps the active facility.
 */
export function parseProduccionRows(
  rows: string[][],
  users: Usuario[],
  facilities: ImportFacility[] = [],
): CsvParseResult<LoteProd> {
  if (rows.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = rows[0]
  const idx = Object.fromEntries(IMPORT_HEADERS.map((h) => [h, headerIndex(header, h)])) as Record<
    ImportHeader,
    number
  >
  const errors = REQUIRED_COLUMNS.filter((h) => idx[h] < 0).map((h) => `Falta la columna '${h}'.`)
  const registeredSedes =
    facilities.length > 0
      ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
      : 'No hay sedes registradas.'
  const hasSeveralSedes = facilities.filter((f) => f.is_active !== false).length > 1

  const out: CsvPreviewRow<LoteProd>[] = rows.slice(1).map((r, i) => {
    const col = (h: ImportHeader) => (idx[h] >= 0 ? String(r[idx[h]] ?? '').trim() : '')
    const rowErrors: string[] = []
    const fecha = col('Fecha')
    const rawProducto = col('Producto')
    const rawCant = col('Cantidad')
    const unidad = col('Unidad')
    const rawHor = col('Horas')
    const rawResp = col('Responsable')
    const notas = col('Notas')

    if (!fecha) rowErrors.push('Fecha vacía')
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) rowErrors.push('Fecha debe ser YYYY-MM-DD')

    const productType = rawProducto ? matchProductType(rawProducto) : null
    if (!rawProducto) rowErrors.push('Producto vacío')
    else if (!productType)
      rowErrors.push(
        `Producto "${rawProducto}" no reconocido. Usa uno de: ${Object.values(PRODUCT_TYPE_LABELS).join(', ')}`,
      )

    const cantidad = parseQuantityText(rawCant)
    if (!rawCant) rowErrors.push('Cantidad vacía')
    else if (cantidad === null || cantidad <= 0 || cantidad > DECIMAL_LIMITS.quantity)
      rowErrors.push(`Cantidad "${rawCant}" no es válida`)

    if (!unidad) rowErrors.push('Unidad vacía')

    const horas = parseDecimalInput(rawHor)
    if (!rawHor) rowErrors.push('Horas vacías')
    else if (horas === null || horas < 0 || horas > DECIMAL_LIMITS.hours)
      rowErrors.push(`Horas "${rawHor}" no es un número válido`)

    // Both are required; 0 is a valid value (a batch with no extra cost).
    const costo = moneyCell(col('Costo'), 'Costo')
    if (typeof costo === 'string') rowErrors.push(costo)
    const salePrice = moneyCell(col('PrecioVenta'), 'PrecioVenta')
    if (typeof salePrice === 'string') rowErrors.push(salePrice)

    let responsable = ''
    if (rawResp) {
      const user = resolveUserRef(rawResp, users)
      if (user) responsable = user._uuid
      else
        rowErrors.push(
          `Responsable "${rawResp}" no coincide con ningún usuario: escribe su nombre o correo tal como está en Usuarios, o deja la celda vacía`,
        )
    }

    const supplies = parseSuppliesCell(col('Insumos'))
    if (supplies.error) rowErrors.push(supplies.error)

    const sedeRaw = col('Sede')
    const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
    if (!sedeRaw && hasSeveralSedes)
      rowErrors.push('Columna Sede: vacía. Con más de una sede debes indicar la del lote')
    if (sedeRaw && facilityId === null)
      rowErrors.push(`Columna Sede: "${sedeRaw}" no es una sede registrada. ${registeredSedes}`)

    if (notas.length > NOTES_MAX)
      rowErrors.push(`Columna Notas: más de ${NOTES_MAX} caracteres (${notas.length})`)

    const cells = IMPORT_HEADERS.map((h) => col(h))
    if (rowErrors.length > 0) return { line: i + 2, ok: false, error: rowErrors.join('; '), cells }

    return {
      line: i + 2,
      ok: true,
      error: '',
      cells,
      data: {
        _uuid: '',
        id: '',
        fecha,
        producto: productType ? PRODUCT_TYPE_LABELS[productType] : rawProducto,
        cantidad: cantidad ?? 0,
        unidad,
        suppliesUsed: supplies.items ?? [],
        responsable,
        horas,
        costo: costo as number,
        sale_price: salePrice as number,
        notas,
        // Left undefined when the CSV has no "Sede" column or the cell is
        // blank: the page stamps the active facility, same as Animales.
        facility: facilityId ?? undefined,
      },
    }
  })

  return { rows: out, errors }
}

/** `parseProduccionRows` over the text of the file (what `CsvImportModal` calls). */
export function parseProduccionCsv(
  text: string,
  users: Usuario[],
  facilities: ImportFacility[] = [],
): CsvParseResult<LoteProd> {
  return parseProduccionRows(parseCsvText(text), users, facilities)
}

/** The same check split into valid and invalid batches. */
export function parseImportRows(
  rows: string[][],
  users: Usuario[],
  facilities: ImportFacility[] = [],
): ParsedImport {
  const res = parseProduccionRows(rows, users, facilities)
  return {
    valid: res.rows.filter((r) => r.ok).map((r) => r.data as LoteProd),
    invalid: res.rows
      .filter((r) => !r.ok)
      .map((r) => ({
        ...emptyLote(r.cells),
        _ok: false as const,
        _error: r.error,
        _line: r.line,
      })),
    errors: res.errors,
  }
}

function emptyLote(cells: string[]): LoteProd {
  const cell = (h: ImportHeader) => cells[importCol(h)] ?? ''
  return {
    _uuid: '',
    id: '',
    fecha: cell('Fecha'),
    producto: cell('Producto'),
    cantidad: 0,
    unidad: cell('Unidad'),
    suppliesUsed: [],
    responsable: '',
    horas: null,
    costo: null,
    sale_price: null,
    notas: cell('Notas'),
  }
}
