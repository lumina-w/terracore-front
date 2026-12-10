import { commaDecimal, parseCommaDecimal } from '@/components/shared/importCommon'
import type { LoteProd, SupplyItem } from '@/features/produccion/types'
import type { Usuario } from '@/features/usuarios/types'
import { PRODUCT_TYPE_LABELS, matchProductType } from '@/features/produccion/produccionService'
import { BATCH_STATUS_LABEL } from '@/features/produccion/types'
import {
  BRANCH_LABEL,
  TYPE_INFO,
  needsAnimals,
  typesOfBranch,
  type Branch,
  type ProductionType,
} from '@/features/produccion/catalog'
import { showsAnimals, showsCrops, type OperationType } from '@/lib/operation'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import {
  canonicalHeader,
  checkFacilityCell,
  checkLocationCell,
  checkNotesCell,
  headerIndex,
  parseMoneyCell,
} from '@/components/shared/importCommon'
import { batchBranch, batchProductionCost } from '@/features/produccion/batchFields'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { deriveCsvOrder } from '@/lib/fieldOrder'

/**
 * Columns of the exported CSV: every column of the Producción table, in its
 * order. `ID`, `Disponible`, `Estado` and the costs are computed, so the import
 * reads past them.
 */
/**
 * Canonical order of Producción fields: shared by the table, the Add/Edit
 * modals and the CSV instructions/template/import.
 */
export const PROD_FIELD_ORDER = [
  'id',
  'nombre',
  'rama',
  'producto',
  'productoNombre',
  'fecha',
  'origen',
  'ubicacion',
  'sede',
  'cantidad',
  'area',
  'disponible',
  'estado',
  'voidedAt',
  'voidReason',
  'insumos',
  'costo',
  'costoTotal',
  'costoUnidad',
  'sale_price',
  'responsable',
  'horas',
  'created_at',
  'notas',
  'acciones',
] as const

export type ProdFieldKey = (typeof PROD_FIELD_ORDER)[number]

const PROD_CSV_BY_KEY: Partial<Record<ProdFieldKey, string | readonly string[]>> = {
  id: 'Identificador único',
  nombre: 'Nombre del lote',
  rama: 'Rama productiva',
  producto: 'Tipo de producto',
  productoNombre: 'Nombre del producto',
  fecha: 'Fecha de producción',
  origen: ['Animales', 'Cultivo'],
  ubicacion: 'Ubicación',
  sede: 'Sede',
  cantidad: ['Cantidad producida', 'Unidad'],
  area: 'Área producida',
  disponible: 'Cantidad disponible',
  estado: 'Estado de producción',
  voidedAt: 'Fecha de anulación',
  voidReason: 'Motivo de anulación',
  insumos: 'Insumos consumidos',
  costo: 'Costo extra',
  costoTotal: 'Costo total',
  costoUnidad: 'Costo por unidad',
  sale_price: 'Precio de venta',
  responsable: 'Responsable',
  horas: 'Horas de trabajo',
  notas: 'Notas del lote',
  created_at: 'Fecha de creación',
}

/**
 * Columns of the import, derived from `PROD_FIELD_ORDER`, minus what the server
 * derives (`Disponible`, `Estado`, the computed costs). `ID` is assigned by the
 * system: the column is read past. The origin is written by name, the way every
 * module links to another: `Animales` lists the names of the animals that produced
 * a livestock batch, `Cultivo` the name of the crop of an agricultural one (which
 * brings its location).
 */
export const IMPORT_HEADERS: readonly string[] = deriveCsvOrder(PROD_FIELD_ORDER, PROD_CSV_BY_KEY)

/** Export and import use the same columns and canonical field order. */
export const EXPORT_HEADERS = IMPORT_HEADERS

export type ImportHeader = (typeof IMPORT_HEADERS)[number]

/** Older names a header of the file may still carry. */
const HEADER_FALLBACKS: Partial<Record<string, string[]>> = {
  'Fecha de producción': ['Fecha prod.', 'Fecha'],
  'Fecha de anulación': ['Fecha anulación'],
  'Motivo de anulación': ['Motivo anulación'],
  'Costo por unidad': ['Costo/u'],
  'Precio de venta': ['Precio venta'],
  'Fecha de creación': ['Fecha creación'],
  'Costo extra': ['Costo prod.', 'Costo'],
  'Área producida': ['Área cosechada', 'Área'],
  'Nombre del lote': ['Nombre'],
  'Rama productiva': ['Rama'],
  'Tipo de producto': ['Tipo'],
  'Nombre del producto': ['Producto'],
  'Cantidad producida': ['Cantidad'],
  'Cantidad disponible': ['Disponible'],
  'Estado de producción': ['Estado'],
  'Insumos consumidos': ['Insumos'],
  'Horas de trabajo': ['Horas'],
  'Notas del lote': ['Notas'],
  Cultivo: ['Ciclo'],
}

type ExampleRow = Record<ImportHeader, string>

const toRow = (r: ExampleRow) => IMPORT_HEADERS.map((h) => r[h])

/** Example row of the livestock side (what an animal operation produces). */
const LIVESTOCK_EXAMPLE: ExampleRow = {
  'Identificador único': '',
  'Nombre del lote': 'Ordeño de la mañana',
  'Rama productiva': 'Pecuaria',
  'Tipo de producto': 'Leche',
  'Nombre del producto': 'Leche cruda de vaca',
  'Fecha de producción': '2026-05-01',
  Animales: 'Lola, Rosa, Canela',
  Cultivo: '',
  Ubicación: 'Sala de ordeño',
  Sede: '',
  'Cantidad producida': '85',
  Unidad: 'L',
  'Área producida': '',
  'Cantidad disponible': '85',
  'Estado de producción': 'Disponible',
  'Fecha de anulación': '2026-05-02',
  'Motivo de anulación': 'Registro duplicado',
  'Insumos consumidos': 'Concentrado 12 kg; Sal mineralizada 1,5 kg',
  'Costo extra': '9000',
  'Costo total': '9000',
  'Costo por unidad': '105,88',
  'Precio de venta': '3200',
  Responsable: 'ana@finca.co',
  'Horas de trabajo': '2',
  'Fecha de creación': '2026-11-17',
  'Notas del lote': 'Ordeño matutino',
}

/** Example row of the crop side (what a crop operation produces). */
const CROP_EXAMPLE: ExampleRow = {
  'Identificador único': '',
  'Nombre del lote': 'Cosecha ladera norte',
  'Rama productiva': 'Agrícola',
  'Tipo de producto': 'Café y cacao',
  'Nombre del producto': 'Café pergamino seco',
  'Fecha de producción': '2026-05-03',
  Animales: '',
  Cultivo: 'Café ladera norte',
  Ubicación: 'Ladera norte',
  Sede: '',
  'Cantidad producida': '240',
  Unidad: 'kg',
  'Área producida': '1,5',
  'Cantidad disponible': '240',
  'Estado de producción': 'Disponible',
  'Fecha de anulación': '2026-05-04',
  'Motivo de anulación': 'Registro duplicado',
  'Insumos consumidos': 'Fertilizante 50 kg',
  'Costo extra': '50000',
  'Costo total': '50000',
  'Costo por unidad': '208,33',
  'Precio de venta': '9500',
  Responsable: 'ana@finca.co',
  'Horas de trabajo': '6',
  'Fecha de creación': '2026-11-17',
  'Notas del lote': 'Primera recolección',
}

export const IMPORT_TEMPLATE_ROW = toRow(LIVESTOCK_EXAMPLE)

/** Position of a column in `IMPORT_HEADERS` (and in every example row). */
export const importCol = (h: ImportHeader) => IMPORT_HEADERS.indexOf(h)

/** Production types that the CSV of an operation type accepts. */
export function productTypesForOperation(
  operationType: OperationType | null | undefined,
): ProductionType[] {
  const branches: Branch[] = []
  if (showsAnimals(operationType)) branches.push('pecuaria')
  if (showsCrops(operationType)) branches.push('agricola')
  return [...new Set(branches.flatMap(typesOfBranch))]
}

/**
 * Product labels the CSV spec lists for the tenant's operation type: livestock
 * only for `ganadera`, crops only for `agricola`, both for `mixta` (or while
 * the status is still unknown).
 */
export function productLabelsForOperation(
  operationType: OperationType | null | undefined,
): string[] {
  return productTypesForOperation(operationType).map((t) => TYPE_INFO[t].label)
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
    .map((r) => r[importCol('Tipo de producto')])
    .join(' / ')
}

export function templateForOperation(operationType: OperationType | null | undefined): string {
  const line = (r: string[]) => r.map((v) => (/[,"]/.test(v) ? `"${v}"` : v)).join(',')
  return [IMPORT_HEADERS.join(','), ...exampleRowsForOperation(operationType).map(line)].join('\n')
}

export function formatSupplies(supplies: SupplyItem[]): string {
  if (!supplies || supplies.length === 0) return '-'
  return supplies.map((s) => `${s.name} ${commaDecimal(s.quantity)} ${s.unit}`).join('; ')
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
export function rowsToCSV(
  rows: LoteProd[],
  resolveUser: (uuid: string) => string | null,
  resolveFacility: (id: string) => string | null = () => null,
  unitCostOf: (supplyId: string) => number | null | undefined = () => null,
  originOf: (r: LoteProd) => string = () => '',
  availableOf: (r: LoteProd) => number | null = () => null,
) {
  const head = EXPORT_HEADERS.join(',')
  const body = rows
    .map((r) => {
      const cost = batchProductionCost(r, unitCostOf)
      return [
        r.id,
        r.nombre ?? '',
        batchBranch(r),
        r.producto,
        r.productoNombre ?? '',
        r.fecha,
        r.rama === 'pecuaria' ? originOf(r) : '',
        r.rama === 'agricola' ? originOf(r) : '',
        r.ubicacion ?? '',
        r.facility ? (resolveFacility(r.facility) ?? '') : '',
        commaDecimal(r.cantidad),
        r.unidad,
        commaDecimal(availableOf(r)),
        BATCH_STATUS_LABEL[r.estado ?? 'disponible'],
        r.voidedAt ? r.voidedAt.slice(0, 10) : '',
        r.voidReason ?? '',
        commaDecimal(r.area),
        formatSupplies(r.suppliesUsed),
        commaDecimal(cost.extra),
        commaDecimal(cost.total),
        cost.perUnit != null ? commaDecimal(Math.round(cost.perUnit * 100) / 100) : '',
        commaDecimal(r.sale_price),
        r.responsable ? (resolveUser(r.responsable) ?? r.responsable) : '',
        commaDecimal(r.horas),
        r.createdAt ? r.createdAt.slice(0, 10) : '',
        r.notas || '',
      ]
        .map(csvEscape)
        .join(',')
    })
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
    const quantity = m ? parseCommaDecimal(m[2], 3) : null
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

/** What the origin columns resolve against: the herd and the crops, by name. */
export type ImportOrigins = {
  animals: { id: string; code: string; name: string }[]
  crops: {
    id: string
    code: string
    name: string
    location?: string
    facility?: string | null
    closedAt?: string | null
  }[]
}

/** A name as the links compare it: no case, accents or extra spaces. */
const nameKey = (s: string) => normalizeText(s)

function branchFromCell(raw: string): Branch | null {
  const key = canonicalHeader(raw)
  if (!key) return null
  return (
    (Object.keys(BRANCH_LABEL) as Branch[]).find(
      (b) => canonicalHeader(b) === key || canonicalHeader(BRANCH_LABEL[b]) === key,
    ) ?? null
  )
}

const REQUIRED_COLUMNS: ImportHeader[] = [
  'Nombre del lote',
  'Tipo de producto',
  'Nombre del producto',
  'Fecha de producción',
  'Ubicación',
  'Cantidad producida',
  'Unidad',
  'Costo extra',
  'Precio de venta',
  'Horas de trabajo',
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

/** Precio venta reads "0 if it is not sold", not "0 if it had no cost". */
function moneyCell(raw: string, label: 'Costo extra' | 'Precio de venta'): number | string {
  const res = parseMoneyCell(
    raw,
    label,
    label === 'Precio de venta' ? 'Escribe 0 si no se vende' : undefined,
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
 * Sede follows Animales (`checkFacilityCell`): the registered name, empty
 * for the active facility, and required once there is more than one active
 * facility. `row.facility` stays `undefined` when the cell is blank or the
 * column is absent, so the caller (the page) stamps the active facility.
 */
export function parseProduccionRows(
  rows: string[][],
  users: Usuario[],
  facilities: ImportFacility[] = [],
  origins: ImportOrigins = { animals: [], crops: [] },
): CsvParseResult<LoteProd> {
  if (rows.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = rows[0]
  const idx = Object.fromEntries(
    IMPORT_HEADERS.map((h) => [h, headerIndex(header, h, ...(HEADER_FALLBACKS[h] ?? []))]),
  ) as Record<ImportHeader, number>
  const errors = REQUIRED_COLUMNS.filter((h) => idx[h] < 0).map((h) => `Falta la columna '${h}'.`)
  const animalsByName = new Map<string, ImportOrigins['animals']>()
  for (const a of origins.animals) {
    const k = nameKey(a.name)
    if (k) animalsByName.set(k, [...(animalsByName.get(k) ?? []), a])
  }

  const out: CsvPreviewRow<LoteProd>[] = rows.slice(1).map((r, i) => {
    const col = (h: ImportHeader) => (idx[h] >= 0 ? String(r[idx[h]] ?? '').trim() : '')
    const rowErrors: string[] = []
    const fecha = col('Fecha de producción')
    const nombre = col('Nombre del lote')
    const rawTipo = col('Tipo de producto')
    const productoNombre = col('Nombre del producto')
    let ubicacion = col('Ubicación')
    const rawRama = col('Rama productiva')
    const rawAnimales = col('Animales')
    const rawCultivo = col('Cultivo')
    const rawArea = col('Área producida')
    const rawCant = col('Cantidad producida')
    const unidad = col('Unidad')
    const rawHor = col('Horas de trabajo')
    const rawResp = col('Responsable')
    const notas = col('Notas del lote')

    if (!nombre) rowErrors.push('Nombre vacío')

    const productType = rawTipo ? matchProductType(rawTipo) : null
    if (!rawTipo) rowErrors.push('Tipo vacío')
    else if (!productType)
      rowErrors.push(
        `Tipo "${rawTipo}" no reconocido. Usa uno de: ${Object.values(PRODUCT_TYPE_LABELS).join(', ')}`,
      )
    if (!productoNombre) rowErrors.push('Producto vacío')

    // The branch is required and must match the type when the type fixes one.
    const fixedBranch = productType ? TYPE_INFO[productType].branch : null
    const cellBranch = rawRama ? branchFromCell(rawRama) : null
    if (rawRama && !cellBranch)
      rowErrors.push(`Rama "${rawRama}" no reconocida. Usa Pecuaria o Agrícola`)
    if (fixedBranch && cellBranch && cellBranch !== fixedBranch)
      rowErrors.push(`Rama "${rawRama}" no corresponde al tipo ${rawTipo}`)
    const rama: Branch = fixedBranch ?? cellBranch ?? (rawCultivo ? 'agricola' : 'pecuaria')

    // The Sede first: it narrows which crop a repeated name means.
    const sede = checkFacilityCell(col('Sede'), facilities, 'la del lote')
    if (sede.error) rowErrors.push(sede.error)

    let animales: string[] = []
    let crop: string | null = null
    const hints: string[] = IMPORT_HEADERS.map(() => '')
    if (rama === 'pecuaria') {
      const names = rawAnimales
        .split(/[,;]/)
        .map((c) => c.trim())
        .filter(Boolean)
      const codes: string[] = []
      for (const name of names) {
        let matches = animalsByName.get(nameKey(name)) ?? []
        if (sede.id) {
          matches = matches.filter(
            (m) =>
              !(m as { facility?: string | null }).facility ||
              (m as { facility?: string | null }).facility === sede.id,
          )
        }
        if (matches.length === 0)
          rowErrors.push(`Columna Animales: "${name}" no está registrado en Animales`)
        else if (matches.length > 1)
          rowErrors.push(
            `Columna Animales: hay ${matches.length} animales llamados "${name}" (${matches.map((m) => m.code).join(', ')}). Cambia el nombre de uno para poder enlazarlo`,
          )
        else {
          animales.push(matches[0].id)
          codes.push(matches[0].code)
        }
      }
      animales = [...new Set(animales)]
      hints[importCol('Animales')] = codes.join(', ')
      if (!names.length && productType && needsAnimals(productType))
        rowErrors.push('Columna Animales: vacía. Escribe los nombres de los animales que aportaron')
      if (rawCultivo) rowErrors.push('Columna Cultivo: un lote pecuario no se vincula a un cultivo')
      const locationError = checkLocationCell(ubicacion)
      if (locationError) rowErrors.push(`${locationError}: un lote pecuario la necesita`)
    } else {
      let matches = rawCultivo
        ? origins.crops.filter((c) => nameKey(c.name) === nameKey(rawCultivo))
        : []
      if (sede.id) {
        matches = matches.filter((c) => !c.facility || c.facility === sede.id)
      }
      if (matches.length > 1) {
        const open = matches.filter((c) => !c.closedAt)
        if (open.length) matches = open
      }
      if (!rawCultivo)
        rowErrors.push(
          'Columna Cultivo: vacía. Escribe el nombre del cultivo del que salió el lote',
        )
      else if (matches.length === 0)
        rowErrors.push(`Columna Cultivo: "${rawCultivo}" no está registrado en Cultivos`)
      else if (matches.length > 1)
        rowErrors.push(
          `Columna Cultivo: hay ${matches.length} cultivos llamados "${rawCultivo}" (${matches.map((c) => c.code).join(', ')}). Cambia el nombre de uno para poder enlazarlo`,
        )
      if (rawAnimales)
        rowErrors.push('Columna Animales: un lote agrícola se vincula a un cultivo, no a animales')
      const cycle = matches.length === 1 ? matches[0] : undefined
      crop = cycle?.id ?? null
      if (cycle) {
        hints[importCol('Cultivo')] = cycle.code
        // The crop brings its location.
        if (cycle.location) ubicacion = cycle.location
        if (cycle.closedAt && fecha && fecha > cycle.closedAt)
          rowErrors.push(
            `Columna Fecha de producción: el cultivo "${rawCultivo}" se cerró el ${cycle.closedAt}, el lote no puede ser posterior`,
          )
      }
      const locationError = checkLocationCell(ubicacion)
      if (locationError) rowErrors.push(locationError)
    }

    const cantidad = parseCommaDecimal(rawCant, 3)
    if (!rawCant) rowErrors.push('Cantidad vacía')
    else if (cantidad === null || cantidad <= 0 || cantidad > DECIMAL_LIMITS.quantity)
      rowErrors.push(`Cantidad "${rawCant}" no es válida`)

    if (!unidad) rowErrors.push('Unidad vacía')

    const area = rawArea ? parseCommaDecimal(rawArea, 2) : null
    if (rawArea && (area === null || area < 0 || area > DECIMAL_LIMITS.area))
      rowErrors.push(`Área "${rawArea}" no es un número válido de hectáreas`)

    const horas = parseCommaDecimal(rawHor, 2)
    if (!rawHor) rowErrors.push('Horas vacías')
    else if (horas === null || horas < 0 || horas > DECIMAL_LIMITS.hours)
      rowErrors.push(`Horas "${rawHor}" no es un número válido`)

    if (!fecha) rowErrors.push('Fecha de producción vacía')
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha))
      rowErrors.push('Fecha de producción debe ser YYYY-MM-DD')

    // Both are required; 0 is a valid value (a batch with no extra cost).
    const costo = moneyCell(col('Costo extra'), 'Costo extra')
    if (typeof costo === 'string') rowErrors.push(costo)
    const salePrice = moneyCell(col('Precio de venta'), 'Precio de venta')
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

    const supplies = parseSuppliesCell(col('Insumos consumidos'))
    if (supplies.error) rowErrors.push(supplies.error)

    const notesError = checkNotesCell(notas, NOTES_MAX, 'Notas del lote')
    if (notesError) rowErrors.push(notesError)

    // The ID is the system's: whatever the file says, the preview shows who assigns it.
    const cells = IMPORT_HEADERS.map((h) =>
      h === 'Identificador único'
        ? 'Lo asigna el sistema'
        : h === 'Sede'
          ? sede.label
          : h === 'Ubicación'
            ? ubicacion
            : col(h),
    )
    if (rowErrors.length > 0)
      return { line: i + 2, ok: false, error: rowErrors.join('; '), cells, hints }

    return {
      line: i + 2,
      ok: true,
      error: '',
      cells,
      hints,
      data: {
        _uuid: '',
        id: '',
        fecha,
        nombre,
        rama,
        tipo: productType ?? 'otro',
        producto: productType ? TYPE_INFO[productType].label : rawTipo,
        productoNombre,
        animales,
        crop,
        area,
        ubicacion,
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
        facility: sede.id,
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
  origins?: ImportOrigins,
): CsvParseResult<LoteProd> {
  return parseProduccionRows(parseCsvText(text), users, facilities, origins)
}

/** The same check split into valid and invalid batches. */
export function parseImportRows(
  rows: string[][],
  users: Usuario[],
  facilities: ImportFacility[] = [],
  origins?: ImportOrigins,
): ParsedImport {
  const res = parseProduccionRows(rows, users, facilities, origins)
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
    fecha: cell('Fecha de producción'),
    nombre: cell('Nombre del lote'),
    producto: cell('Tipo de producto'),
    productoNombre: cell('Nombre del producto'),
    cantidad: 0,
    unidad: cell('Unidad'),
    suppliesUsed: [],
    responsable: '',
    horas: null,
    costo: null,
    sale_price: null,
    notas: cell('Notas del lote'),
  }
}
