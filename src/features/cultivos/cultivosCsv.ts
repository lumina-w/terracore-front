import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { ImportColumnSpec } from '@/components/shared/importSpec'
import {
  facilitySpec,
  headerIndex,
  moneySpec,
  notesSpec,
  optionsNote,
  parseMoneyCell,
} from '@/components/shared/importCommon'
import { csvEscape, parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import {
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  isCropStatus,
  isCropType,
  type Crop,
  type CropDraft,
} from './types'

/**
 * Columns of the file, in the order of the Cultivos table (ID, Tipo, Variedad, Siembra,
 * Área, Estado, Sede, Notas); the two costs have no table column, so they go last. The
 * export, the template, the preview and the spec table all use this order.
 */
export const CSV_HEADERS = [
  'ID',
  'Tipo',
  'Variedad',
  'Siembra',
  'Hectareas',
  'Estado',
  'Sede',
  'Notas',
  'CostoSiembra',
  'CostoMantenimiento',
] as const

/** Columns that may be left empty: Estado (empty = Activo), Sede (empty = active one) and Notas. */
export const CROP_OPTIONAL_COLS = ['Estado', 'Sede', 'Notas']

export const CSV_REQUIRED_HEADERS = CSV_HEADERS.filter((h) => !CROP_OPTIONAL_COLS.includes(h))

const NOTE_MAX = 2000

/** The import guide: one row per column of `CSV_HEADERS`, same order. */
export function cropImportSpecs(facilityNames: string[] = []): ImportColumnSpec[] {
  const specs: Omit<ImportColumnSpec, 'required'>[] = [
    {
      col: 'ID',
      type: 'id',
      desc: 'Identificador único del lote',
      ex: 'PLA-001',
      note: 'Máximo 50 caracteres. Único por empresa: no puede repetirse en el archivo ni existir ya en el sistema',
    },
    {
      col: 'Tipo',
      type: 'option',
      desc: 'Tipo de cultivo',
      ex: CROP_TYPE_LABEL.platano,
      note: optionsNote(
        CROP_TYPES.map((t) => CROP_TYPE_LABEL[t]),
        'Exactamente uno de (se aceptan sin tilde):',
      ),
    },
    {
      col: 'Variedad',
      type: 'text',
      desc: 'Variedad sembrada',
      ex: 'Hartón',
      note: 'Máximo 100 caracteres',
    },
    {
      col: 'Siembra',
      type: 'date',
      desc: 'Fecha de siembra',
      ex: '2026-01-15',
      note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato. No puede ser futura',
    },
    {
      col: 'Hectareas',
      type: 'number',
      desc: 'Área sembrada en hectáreas',
      ex: '2.50',
      note: 'Número mayor a 0, punto para decimales (hasta 2), sin unidades ni texto',
    },
    {
      col: 'Estado',
      type: 'option',
      desc: 'Estado del cultivo',
      ex: CROP_STATUS_LABEL.activo,
      note: optionsNote(
        CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]),
        'Uno de (vacío = Activo):',
      ),
    },
    facilitySpec(facilityNames, 'Sede a la que pertenece el cultivo'),
    notesSpec('Observaciones del lote', 'Lote de la ladera norte', NOTE_MAX),
    moneySpec('CostoSiembra', 'Costo de la siembra en COP', '450000'),
    moneySpec('CostoMantenimiento', 'Costo del ciclo o mantenimiento en COP', '120000'),
  ]
  return specs.map((s) => ({ ...s, required: !CROP_OPTIONAL_COLS.includes(s.col) }))
}

/** The spec table with no facility list, for callers that do not know the facilities. */
export const CROP_CSV_SPECS: ImportColumnSpec[] = cropImportSpecs()

/** "Descargar plantilla": the import columns and two rows that pass `parseCropsCsv`. */
export function cropCsvTemplate(facilityNames: string[] = []) {
  const sede = facilityNames[0] ?? ''
  return {
    filename: 'plantilla-cultivos.csv',
    headers: CSV_HEADERS,
    rows: [
      [
        'PLA-001',
        'Plátano',
        'Hartón',
        '2026-01-15',
        '2.50',
        'Activo',
        sede,
        'Lote de la ladera norte',
        '450000',
        '120000',
      ],
      ['CAC-001', 'Cacao', 'CCN-51', '2025-11-02', '1.75', 'Activo', sede, '', '0', '0'],
    ],
  }
}

/** `Plátano`, `platano` and ` PLATANO ` are the same word. */
const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/**
 * Accepted header spellings per column: the current name, older names and the API field
 * name. "Codigo"/"Código" is read as "ID" by `headerIndex`.
 */
const HEADER_ALIASES = {
  code: ['ID', 'code'],
  type: ['Tipo', 'type'],
  variety: ['Variedad', 'variety'],
  date: ['Siembra', 'Fecha siembra', 'planting_date'],
  area: ['Hectareas', 'Área', 'area_hectares'],
  status: ['Estado', 'status'],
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
    type: col('type'),
    variety: col('variety'),
    date: col('date'),
    area: col('area'),
    status: col('status'),
    facility: col('facility'),
    note: col('note'),
    plantingCost: col('plantingCost'),
    maintenanceCost: col('maintenanceCost'),
  }

  const errors: string[] = []
  if (idx.code < 0) errors.push("Falta columna 'ID'.")
  if (idx.type < 0) errors.push("Falta columna 'Tipo'.")
  if (idx.variety < 0) errors.push("Falta columna 'Variedad'.")
  if (idx.date < 0) errors.push("Falta columna 'Siembra'.")
  if (idx.area < 0) errors.push("Falta columna 'Hectareas'.")
  if (idx.plantingCost < 0) errors.push("Falta columna 'CostoSiembra'.")
  if (idx.maintenanceCost < 0) errors.push("Falta columna 'CostoMantenimiento'.")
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
    const rawType = cell(r, idx.type)
    const variety = cell(r, idx.variety)
    const date = cell(r, idx.date)
    const area = cell(r, idx.area)
    const rawStatus = cell(r, idx.status)
    const sede = cell(r, idx.facility)
    const note = cell(r, idx.note)
    const rawPlantingCost = cell(r, idx.plantingCost)
    const rawMaintenanceCost = cell(r, idx.maintenanceCost)
    const type = norm(rawType)
    const status = norm(rawStatus) || 'activo'
    const facility = resolveFacilityIdCSV(sede, facilities)

    const problems: string[] = []
    if (!code) problems.push('Columna ID: vacío (requerido)')
    else if (code.length > 50) problems.push('Columna ID: máximo 50 caracteres')
    else if (seen.has(code.toLowerCase()))
      problems.push(
        `Columna ID: "${code}" duplicado, ya existe en el sistema o se repite en el archivo`,
      )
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
    if (rawStatus && !isCropStatus(status))
      problems.push(
        `Columna Estado: "${rawStatus}" no reconocido, esperado: ${CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]).join(', ')}`,
      )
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
        isCropType(type) ? CROP_TYPE_LABEL[type] : rawType,
        variety,
        date,
        area,
        isCropStatus(status) ? CROP_STATUS_LABEL[status] : rawStatus,
        sede ? (facilities.find((f) => f.id === facility)?.name ?? sede) : '',
        note,
        rawPlantingCost,
        rawMaintenanceCost,
      ],
      data: ok
        ? {
            code,
            type: type as CropDraft['type'],
            variety,
            area_hectares: area,
            planting_date: date,
            planting_cost: String(plantingCost),
            maintenance_cost: String(maintenanceCost),
            status: status as CropDraft['status'],
            facility,
            note,
          }
        : undefined,
    })
  })

  return { rows, errors }
}

/**
 * The file the module exports: same columns the import reads, so it can be imported back.
 * Sede is written by name when `facilityNameById` is given, empty otherwise.
 */
export function cropsToCsv(rows: Crop[], facilityNameById?: Map<string, string>): string {
  const head = CSV_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.code,
        CROP_TYPE_LABEL[r.type],
        r.variety,
        r.planting_date,
        r.area_hectares,
        CROP_STATUS_LABEL[r.status],
        (r.facility && facilityNameById?.get(r.facility)) || '',
        r.note,
        r.planting_cost ?? '',
        r.maintenance_cost ?? '',
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}
