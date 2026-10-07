import type { LoteProd, SupplyItem } from './types'
import { parseQuantityText } from '@/lib/quantity'
import type { Usuario } from '@/features/usuarios/types'
import { PRODUCT_TYPE_LABELS, matchProductType } from './produccionService'
import { isInCategoryGroup, type BackendBatch, type CategoryGroup } from './types'
import { showsAnimals, showsCrops, type OperationType } from '@/lib/operation'
import { DECIMAL_LIMITS, parseDecimalInput } from './numbers'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'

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
 * Columns of the import template. There is no `Lote`: the backend generates the
 * code and ignores one sent over REST, so asking for it only made the user
 * invent a value that was thrown away. A file exported from this page still
 * imports, since an extra `Lote` column is read past.
 *
 * `Sede` is optional, like `Responsable`, `Insumos` and `Notas`: a blank cell
 * or a missing column both mean "use the facility on screen", same as
 * Animales (`resolveFacilityIdCSV`, `animalesService.ts`).
 */
export const IMPORT_HEADERS = [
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
  'Sede',
]

export const IMPORT_TEMPLATE_ROW = [
  '2026-05-01',
  'Leche',
  '180',
  'L',
  'Concentrado 44 kg; Sal mineralizada 1,5 kg',
  'ana@finca.co',
  '4,5',
  '0',
  '3200',
  'Ordeño matutino',
  '',
]

/** Example rows of the livestock side (what an animal operation produces). */
const LIVESTOCK_EXAMPLE_ROW = IMPORT_TEMPLATE_ROW

/** Example rows of the crop side (what a crop operation produces). */
const CROP_EXAMPLE_ROW = [
  '2026-05-03',
  'Café',
  '350',
  'kg',
  'Fertilizante 50 kg',
  'ana@finca.co',
  '6',
  '50000',
  '9500',
  'Cosecha del lote norte',
  '',
]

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
  if (showsAnimals(operationType)) rows.push(LIVESTOCK_EXAMPLE_ROW)
  if (showsCrops(operationType)) rows.push(CROP_EXAMPLE_ROW)
  return rows
}

/** Concrete examples for the Producto and Unidad rows of the spec. */
export function productExampleFor(operationType: OperationType | null | undefined): string {
  return exampleRowsForOperation(operationType)
    .map((r) => r[1])
    .join(' / ')
}

export function templateForOperation(operationType: OperationType | null | undefined): string {
  const line = (r: string[]) => r.map((v) => (/[,"]/.test(v) ? `"${v}"` : v)).join(',')
  return [IMPORT_HEADERS.join(','), ...exampleRowsForOperation(operationType).map(line)].join('\n')
}

export function formatSupplies(supplies: SupplyItem[]): string {
  if (!supplies || supplies.length === 0) return '—'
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

export function parseCSV(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = [],
    field = '',
    inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQ = false
      } else field += c
    } else {
      if (c === '"') inQ = true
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
  }
  if (field.length || cur.length) {
    cur.push(field)
    rows.push(cur)
  }
  return rows.filter((r) => r.some((x) => x.trim()))
}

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
 * A comma with no space after it stays a decimal comma. Empty, `—` or `-` is no
 * supplies. The lines are descriptive history: an import never discounts stock.
 */
export function parseSuppliesCell(
  cell: string,
): { items: SupplyItem[]; error: null } | { items: null; error: string } {
  const text = cell.trim()
  if (!text || text === '—' || text === '-') return { items: [], error: null }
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

const REQUIRED_COLUMNS: Array<[string, string]> = [
  ['fecha', 'Fecha'],
  ['producto', 'Producto'],
  ['cantidad', 'Cantidad'],
  ['unidad', 'Unidad'],
  ['horas', 'Horas'],
  ['costo', 'Costo'],
  ['precioventa', 'PrecioVenta'],
]

/**
 * Whether the parser requires this column of the file (`Fecha`, `PrecioVenta`...):
 * the spec table of the import modal reads it from here, so it cannot drift
 * from `parseImportRows`.
 */
export function isRequiredImportColumn(col: string): boolean {
  const key = (v: string) => v.toLowerCase().replace(/[\s_*-]+/g, '')
  return REQUIRED_COLUMNS.some(([k]) => key(k) === key(col))
}

/**
 * Validates the rows of a production CSV (header first) into batches ready for
 * `importLotes`. `responsable` comes out as a user UUID, which is what the
 * backend's `responsible` field takes, or empty when the cell was empty.
 *
 * `facilities` resolves an optional "Sede" cell the same way Animales does:
 * exact, case-insensitive name match. `row.facility` stays `undefined` when
 * the column is absent or the cell is blank, so the caller (the page) stamps
 * the active facility, same as a manual create.
 */
export function parseImportRows(
  rows: string[][],
  users: Usuario[],
  facilities: { id: string; name: string }[] = [],
): ParsedImport {
  if (rows.length < 2)
    return { valid: [], invalid: [], errors: ['El archivo está vacío o sin datos.'] }

  const hdr = rows[0].map(normalizeText)
  // `Precio_venta` / `Precio venta` are read as `PrecioVenta`.
  const normKey = (h: string) => h.replace(/[\s_-]+/g, '')
  const hdrKeys = hdr.map(normKey)
  const idx = (n: string) => hdrKeys.indexOf(normKey(n))
  const errors = REQUIRED_COLUMNS.filter(([key]) => idx(key) < 0).map(
    ([, label]) => `Falta la columna '${label}'.`,
  )
  const col = (r: string[], k: string) => (idx(k) >= 0 ? String(r[idx(k)] ?? '').trim() : '')

  const valid: LoteProd[] = []
  const invalid: ImportRowError[] = []

  rows.slice(1).forEach((r, i) => {
    const rowErrors: string[] = []
    const fecha = col(r, 'fecha')
    const rawProducto = col(r, 'producto')
    const rawCant = col(r, 'cantidad')
    const unidad = col(r, 'unidad')
    const rawHor = col(r, 'horas')
    const rawResp = col(r, 'responsable')
    const rawCosto = col(r, 'costo')
    const rawPrecio = col(r, 'precioventa')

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
    const costo = parseDecimalInput(rawCosto)
    if (!rawCosto) rowErrors.push('Costo vacío (escribe 0 si no tuvo costo)')
    else if (costo === null || costo < 0 || costo > DECIMAL_LIMITS.money)
      rowErrors.push(`Costo "${rawCosto}" no es un número válido`)
    const salePrice = parseDecimalInput(rawPrecio)
    if (!rawPrecio) rowErrors.push('PrecioVenta vacío (escribe 0 si no se vende)')
    else if (salePrice === null || salePrice < 0 || salePrice > DECIMAL_LIMITS.money)
      rowErrors.push(`PrecioVenta "${rawPrecio}" no es un número válido`)

    let responsable = ''
    if (rawResp) {
      const user = resolveUserRef(rawResp, users)
      if (user) responsable = user._uuid
      else
        rowErrors.push(
          `Responsable "${rawResp}" no coincide con ningún usuario: escribe su nombre o correo tal como está en Usuarios, o deja la celda vacía`,
        )
    }

    const supplies = parseSuppliesCell(col(r, 'insumos'))
    if (supplies.error) rowErrors.push(supplies.error)

    const sedeRaw = col(r, 'sede')
    const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
    if (sedeRaw && facilityId === null)
      rowErrors.push(`Sede "${sedeRaw}" no coincide con ninguna sede`)

    const row: LoteProd = {
      _uuid: '',
      id: '',
      fecha,
      producto: productType ? PRODUCT_TYPE_LABELS[productType] : rawProducto,
      cantidad: cantidad ?? 0,
      unidad,
      suppliesUsed: supplies.items ?? [],
      responsable,
      horas,
      costo,
      sale_price: salePrice,
      notas: col(r, 'notas'),
      // Left undefined when the CSV has no "Sede" column or the cell is
      // blank: the page stamps the active facility, same as Animales.
      facility: sedeRaw ? (facilityId ?? undefined) : undefined,
    }

    if (rowErrors.length > 0)
      invalid.push({ ...row, _ok: false, _error: rowErrors.join('; '), _line: i + 2 })
    else valid.push(row)
  })

  return { valid, invalid, errors }
}
