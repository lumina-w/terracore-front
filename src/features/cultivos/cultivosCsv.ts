import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import { headerIndex, parseMoneyCell } from '@/components/shared/importCommon'
import { csvEscape, parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import {
  CLOSE_REASON_LABEL,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  LEGACY_CROP_TYPES,
  LOSS_CAUSE_LABEL,
  isCropType,
  lostArea,
  type Crop,
  type CropDraft,
} from './types'

/**
 * Columns of the file, in the order of the Cultivos table (ID, Nombre, Tipo, Variedad,
 * Siembra, Área, Ubicación, Sede, Notas). The two costs have no table column: they sit
 * next to the area, the way Animales puts its acquisition date next to the price. The
 * template, the preview and the spec table use this order; the export adds the cycle
 * after it (`CSV_EXPORT_HEADERS`). There is no Estado column: an imported crop starts
 * its cycle, and closing it is its own action.
 */
export const CSV_HEADERS = [
  'ID',
  'Nombre',
  'Tipo',
  'Variedad',
  'Siembra',
  'Hectareas',
  'CostoSiembra',
  'CostoMantenimiento',
  'Ubicación',
  'Sede',
  'Notas',
] as const

/** Columns that may be left empty: Sede (empty = active one) and Notas. */
export const CROP_OPTIONAL_COLS = ['Sede', 'Notas']

/**
 * The export: the import columns plus how the cycle stands, which only reads. The
 * import ignores these, so an exported file imports back as open cycles.
 */
export const CSV_EXPORT_HEADERS = [
  ...CSV_HEADERS,
  'Estado',
  'MotivoCierre',
  'FechaCierre',
  'CausaPerdida',
  'NotasCierre',
  'HectareasPerdidas',
] as const

export const CSV_REQUIRED_HEADERS = CSV_HEADERS.filter((h) => !CROP_OPTIONAL_COLS.includes(h))

export const CROP_NOTE_MAX = 2000
const NOTE_MAX = CROP_NOTE_MAX

/** `CER-001`: the prefix of a category and three digits. */
const ID_RE = new RegExp(`^(${Object.values(CROP_TYPE_PREFIX).join('|')})-\\d{3}$`)

/** "Descargar plantilla": the import columns and two rows that pass `parseCropsCsv`. */
export function cropCsvTemplate(facilityNames: string[] = []) {
  const sede = facilityNames[0] ?? ''
  return {
    filename: 'plantilla-cultivos.csv',
    headers: CSV_HEADERS,
    rows: [
      [
        'FRU-001',
        'Plátano',
        'Frutales',
        'Hartón',
        '2026-01-15',
        '2.50',
        '450000',
        '120000',
        'Lote 3',
        sede,
        'Lote de la ladera norte',
      ],
      [
        'BEB-001',
        'Cacao',
        'Cultivos para bebidas',
        'CCN-51',
        '2025-11-02',
        '1.75',
        '0',
        '0',
        'Ladera norte',
        sede,
        '',
      ],
    ],
  }
}

/** `Plátano`, `platano` and ` PLATANO ` are the same word. */
const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** `Cultivos para bebidas` and `bebidas` are the same category. */
const TYPE_BY_LABEL = new Map(CROP_TYPES.map((t) => [norm(CROP_TYPE_LABEL[t]), t]))

/**
 * Accepted header spellings per column: the current name, older names and the API field
 * name. "Codigo"/"Código" is read as "ID" by `headerIndex`.
 */
const HEADER_ALIASES = {
  code: ['ID', 'code'],
  name: ['Nombre', 'name'],
  type: ['Tipo', 'type'],
  variety: ['Variedad', 'variety'],
  date: ['Siembra', 'Fecha siembra', 'planting_date'],
  area: ['Hectareas', 'Área', 'area_hectares'],
  location: ['Ubicación', 'Ubicacion', 'location'],
  facility: ['Sede', 'facility'],
  note: ['Notas', 'Nota', 'note'],
  plantingCost: ['CostoSiembra', 'planting_cost'],
  maintenanceCost: ['CostoMantenimiento', 'CostoCiclo', 'maintenance_cost'],
} satisfies Record<string, string[]>

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

export interface ParseCropsOptions {
  /** Codes already in the system: a row repeating one cannot be imported. */
  existingCodes?: string[]
  /** Facilities of the tenant, to resolve the `Sede` column by name. */
  facilities?: { id: string; name: string; is_active?: boolean }[]
}

/**
 * Checks an uploaded file row by row, the way the Animales import does: every
 * line comes back as ok or with the reasons it cannot be imported, so the
 * preview can show both and the user imports only the good ones. `data` of an ok
 * row is exactly what `POST /crops/import/` takes (facility stays null when the
 * file leaves it blank: the page stamps the active one). Sede follows the Animales
 * rule: the exact name of a registered facility, empty only with a single active one.
 */
export function parseCropsCsv(
  text: string,
  { existingCodes = [], facilities = [] }: ParseCropsOptions = {},
): CsvParseResult<CropDraft> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = table[0]
  const col = (name: keyof typeof HEADER_ALIASES) => headerIndex(header, ...HEADER_ALIASES[name])
  const idx = {
    code: col('code'),
    name: col('name'),
    type: col('type'),
    variety: col('variety'),
    date: col('date'),
    area: col('area'),
    location: col('location'),
    facility: col('facility'),
    note: col('note'),
    plantingCost: col('plantingCost'),
    maintenanceCost: col('maintenanceCost'),
  }

  const errors: string[] = []
  if (idx.code < 0) errors.push("Falta columna 'ID'.")
  if (idx.name < 0) errors.push("Falta columna 'Nombre'.")
  if (idx.type < 0) errors.push("Falta columna 'Tipo'.")
  if (idx.variety < 0) errors.push("Falta columna 'Variedad'.")
  if (idx.date < 0) errors.push("Falta columna 'Siembra'.")
  if (idx.area < 0) errors.push("Falta columna 'Hectareas'.")
  if (idx.plantingCost < 0) errors.push("Falta columna 'CostoSiembra'.")
  if (idx.maintenanceCost < 0) errors.push("Falta columna 'CostoMantenimiento'.")
  if (idx.location < 0) errors.push("Falta columna 'Ubicación'.")
  if (errors.length > 0) return { rows: [], errors }

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const seen = new Set(existingCodes.map((c) => c.trim().toLowerCase()))
  const today = todayInBogota()
  const hasSeveralSedes = facilities.filter((f) => f.is_active !== false).length > 1
  const registeredSedes =
    facilities.length > 0
      ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
      : 'No hay sedes registradas.'
  const rows: CsvPreviewRow<CropDraft>[] = []

  table.slice(1).forEach((r, i) => {
    const code = cell(r, idx.code)
    const rawName = cell(r, idx.name)
    const rawType = cell(r, idx.type)
    const variety = cell(r, idx.variety)
    const date = cell(r, idx.date)
    const area = cell(r, idx.area)
    const location = cell(r, idx.location)
    const sede = cell(r, idx.facility)
    const note = cell(r, idx.note)
    const rawPlantingCost = cell(r, idx.plantingCost)
    const rawMaintenanceCost = cell(r, idx.maintenanceCost)
    // Plátano, Cacao, Maíz and Café were types before the categories: an old file
    // still reads, with the old type as the name when the row has none.
    const legacy = LEGACY_CROP_TYPES[norm(rawType)]
    const type = legacy ? legacy.type : (TYPE_BY_LABEL.get(norm(rawType)) ?? norm(rawType))
    const name = rawName || legacy?.name || ''
    const facility = resolveFacilityIdCSV(sede, facilities)

    const problems: string[] = []
    if (!code) problems.push('Columna ID: vacío (requerido)')
    else if (!ID_RE.test(code))
      problems.push(`Columna ID: "${code}" formato inválido: debe ser PREFIJO-NNN (ej: CER-001)`)
    else if (isCropType(type) && code.split('-')[0] !== CROP_TYPE_PREFIX[type])
      problems.push(
        `Columna ID: prefijo "${code.split('-')[0]}" no corresponde al tipo "${CROP_TYPE_LABEL[type]}": esperado "${CROP_TYPE_PREFIX[type]}"`,
      )
    else if (seen.has(code.toLowerCase()))
      problems.push(
        `Columna ID: "${code}" duplicado, ya existe en el sistema o se repite en el archivo`,
      )
    if (!name) problems.push('Columna Nombre: vacío (requerido)')
    else if (name.length > 100) problems.push('Columna Nombre: máximo 100 caracteres')
    if (!rawType) problems.push('Columna Tipo: vacío (requerido)')
    else if (!isCropType(type))
      problems.push(
        `Columna Tipo: "${rawType}" no reconocido, esperado: ${CROP_TYPES.map((t) => CROP_TYPE_LABEL[t]).join(', ')}`,
      )
    if (!variety) problems.push('Columna Variedad: vacío (requerido)')
    else if (variety.length > 100) problems.push('Columna Variedad: máximo 100 caracteres')
    if (!date) problems.push('Columna Siembra: vacío (requerido)')
    else if (!isRealDate(date)) problems.push(`Columna Siembra: "${date}" debe ser YYYY-MM-DD`)
    else if (date > today) problems.push('Columna Siembra: no puede ser una fecha futura')
    if (!area) problems.push('Columna Hectareas: vacío (requerido)')
    else if (!/^\d+(\.\d{1,2})?$/.test(area) || !(Number(area) > 0))
      problems.push(
        `Columna Hectareas: "${area}" debe ser un número mayor a 0, con punto y hasta 2 decimales`,
      )
    else if (Number(area) >= 1e8) problems.push('Columna Hectareas: el valor es demasiado grande')
    if (!location) problems.push('Columna Ubicación: vacío (requerido)')
    else if (location.length > 100) problems.push('Columna Ubicación: máximo 100 caracteres')
    if (!sede && hasSeveralSedes)
      problems.push('Columna Sede: vacía. Con más de una sede debes indicar la del cultivo')
    if (sede && facility === null)
      problems.push(`Columna Sede: "${sede}" no es una sede registrada. ${registeredSedes}`)
    if (note.length > NOTE_MAX) problems.push(`Columna Notas: máximo ${NOTE_MAX} caracteres`)
    const money = (label: string, raw: string): number | null => {
      const res = parseMoneyCell(raw, label)
      if ('error' in res) {
        problems.push(res.error)
        return null
      }
      if (res.value > DECIMAL_LIMITS.money) {
        problems.push(`Columna ${label}: el valor es demasiado grande`)
        return null
      }
      return res.value
    }
    const plantingCost = money('CostoSiembra', rawPlantingCost)
    const maintenanceCost = money('CostoMantenimiento', rawMaintenanceCost)

    const ok = problems.length === 0
    if (ok) seen.add(code.toLowerCase())
    rows.push({
      line: i + 2,
      ok,
      error: problems.join('; '),
      cells: [
        code,
        name,
        isCropType(type) ? CROP_TYPE_LABEL[type] : rawType,
        variety,
        date,
        area,
        rawPlantingCost,
        rawMaintenanceCost,
        location,
        sede ? (facilities.find((f) => f.id === facility)?.name ?? sede) : '',
        note,
      ],
      data: ok
        ? {
            code,
            type: type as CropDraft['type'],
            name,
            variety,
            area_hectares: area,
            planting_date: date,
            planting_cost: String(plantingCost),
            maintenance_cost: String(maintenanceCost),
            location,
            facility,
            note,
          }
        : undefined,
    })
  })

  return { rows, errors }
}

/**
 * The file the module exports: the columns the import reads (so it imports back) plus the
 * cycle, read-only.
 * Sede is written by name when `facilityNameById` is given, empty otherwise.
 */
export function cropsToCsv(rows: Crop[], facilityNameById?: Map<string, string>): string {
  const head = CSV_EXPORT_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.code,
        r.name,
        CROP_TYPE_LABEL[r.type],
        r.variety,
        r.planting_date,
        r.area_hectares,
        r.planting_cost ?? '',
        r.maintenance_cost ?? '',
        r.location,
        (r.facility && facilityNameById?.get(r.facility)) || '',
        r.note,
        CROP_STATUS_LABEL[r.status],
        r.close_reason ? CLOSE_REASON_LABEL[r.close_reason] : '',
        r.closed_at ?? '',
        r.loss_cause ? LOSS_CAUSE_LABEL[r.loss_cause] : '',
        r.close_note,
        r.partial_losses.length > 0 ? lostArea(r).toFixed(2) : '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}
