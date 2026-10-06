import { resolveFacilityIdCSV } from '@/features/animales/animalesService'
import type { ImportColumnSpec } from '@/components/shared/importSpec'
import { csvEscape, parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { DECIMAL_LIMITS, parseDecimalInput } from '@/features/produccion/numbers'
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

/** Columns of the file, in the order the module exports and previews them. */
export const CSV_HEADERS = [
  'Codigo',
  'Tipo',
  'Variedad',
  'Hectareas',
  'Siembra',
  'CostoSiembra',
  'CostoMantenimiento',
  'Estado',
  'Notas',
] as const

export const CSV_REQUIRED_HEADERS = [
  'Codigo',
  'Tipo',
  'Variedad',
  'Hectareas',
  'Siembra',
  'CostoSiembra',
  'CostoMantenimiento',
] as const

export const CSV_TEMPLATE =
  [...CSV_HEADERS, 'Sede'].join(',') +
  '\nPLA-001,Plátano,Hartón,2.50,2026-01-15,450000,120000,Activo,Lote de la ladera norte,' +
  '\nCAC-001,Cacao,CCN-51,1.75,2025-11-02,0,0,Activo,,'

export const CROP_CSV_SPECS: ImportColumnSpec[] = [
  {
    col: 'Codigo',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Codigo'),
    type: 'text',
    desc: 'Código único del lote',
    ex: 'PLA-001',
    note: 'Máximo 50 caracteres. Único por empresa: no puede repetirse en el archivo ni existir ya en el sistema',
  },
  {
    col: 'Tipo',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Tipo'),
    type: 'option',
    desc: 'Tipo de cultivo',
    ex: CROP_TYPE_LABEL.platano,
    note: `Exactamente uno de: ${CROP_TYPES.map((t) => CROP_TYPE_LABEL[t]).join(', ')} (se aceptan sin tilde)`,
  },
  {
    col: 'Variedad',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Variedad'),
    type: 'text',
    desc: 'Variedad sembrada',
    ex: 'Hartón',
    note: 'Máximo 100 caracteres',
  },
  {
    col: 'Hectareas',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Hectareas'),
    type: 'number',
    desc: 'Superficie sembrada en hectáreas',
    ex: '2.50',
    note: 'Número mayor a 0, punto para decimales (hasta 2), sin unidades ni texto',
  },
  {
    col: 'Siembra',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Siembra'),
    type: 'date',
    desc: 'Fecha de siembra',
    ex: '2026-01-15',
    note: 'Solo YYYY-MM-DD, no DD/MM/YYYY ni otro formato. No puede ser futura',
  },
  {
    col: 'CostoSiembra',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('CostoSiembra'),
    type: 'number',
    desc: 'Costo de la siembra en COP',
    ex: '450000',
    note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
  },
  {
    col: 'CostoMantenimiento',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('CostoMantenimiento'),
    type: 'number',
    desc: 'Costo del ciclo o mantenimiento en COP',
    ex: '120000',
    note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
  },
  {
    col: 'Estado',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Estado'),
    type: 'option',
    desc: 'Estado del cultivo',
    ex: CROP_STATUS_LABEL.activo,
    note: `Uno de: ${CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]).join(', ')}. Vacío = Activo`,
  },
  {
    col: 'Notas',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Notas'),
    type: 'text',
    desc: 'Observaciones del lote',
    ex: 'Lote de la ladera norte',
    note: 'Máximo 2000 caracteres',
  },
  {
    col: 'Sede',
    required: (CSV_REQUIRED_HEADERS as readonly string[]).includes('Sede'),
    type: 'text',
    desc: 'Sede a la que pertenece el cultivo',
    ex: 'Finca La Esperanza',
    note: 'Opcional: nombre exacto de una sede existente; vacía usa la sede activa',
  },
]

/** `Plátano`, `platano` and ` PLATANO ` are the same word. */
const norm = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

const headerKey = (s: string) => norm(s).replace(/[\s_-]+/g, '')

/** Accepted header spellings per column: the Spanish name and the API field name. */
const HEADER_ALIASES: Record<string, string[]> = {
  code: ['codigo', 'code'],
  type: ['tipo', 'type'],
  variety: ['variedad', 'variety'],
  area: ['hectareas', 'areahectares', 'area'],
  date: ['siembra', 'fechasiembra', 'plantingdate'],
  plantingCost: ['costosiembra', 'plantingcost'],
  maintenanceCost: ['costomantenimiento', 'costociclo', 'maintenancecost'],
  status: ['estado', 'status'],
  note: ['notas', 'nota', 'note'],
  facility: ['sede', 'facility'],
}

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
  /** Facilities of the tenant, to resolve the optional `Sede` column by name. */
  facilities?: { id: string; name: string }[]
}

/**
 * Checks an uploaded file row by row, the way the Animales import does: every
 * line comes back as ok or with the reasons it cannot be imported, so the
 * preview can show both and the user imports only the good ones. `data` of an ok
 * row is exactly what `POST /crops/import/` takes (facility stays null when the
 * file leaves it blank: the page stamps the active one).
 */
export function parseCropsCsv(
  text: string,
  { existingCodes = [], facilities = [] }: ParseCropsOptions = {},
): CsvParseResult<CropDraft> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = table[0].map(headerKey)
  const col = (name: keyof typeof HEADER_ALIASES) =>
    header.findIndex((h) => HEADER_ALIASES[name].includes(h))
  const idx = {
    code: col('code'),
    type: col('type'),
    variety: col('variety'),
    area: col('area'),
    date: col('date'),
    plantingCost: col('plantingCost'),
    maintenanceCost: col('maintenanceCost'),
    status: col('status'),
    note: col('note'),
    facility: col('facility'),
  }

  const errors: string[] = []
  if (idx.code < 0) errors.push("Falta columna 'Codigo'.")
  if (idx.type < 0) errors.push("Falta columna 'Tipo'.")
  if (idx.variety < 0) errors.push("Falta columna 'Variedad'.")
  if (idx.area < 0) errors.push("Falta columna 'Hectareas'.")
  if (idx.date < 0) errors.push("Falta columna 'Siembra'.")
  if (idx.plantingCost < 0) errors.push("Falta columna 'CostoSiembra'.")
  if (idx.maintenanceCost < 0) errors.push("Falta columna 'CostoMantenimiento'.")
  if (errors.length > 0) return { rows: [], errors }

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const seen = new Set(existingCodes.map((c) => c.trim().toLowerCase()))
  const today = todayInBogota()
  const rows: CsvPreviewRow<CropDraft>[] = []

  table.slice(1).forEach((r, i) => {
    const code = cell(r, idx.code)
    const rawType = cell(r, idx.type)
    const variety = cell(r, idx.variety)
    const area = cell(r, idx.area)
    const date = cell(r, idx.date)
    const rawPlantingCost = cell(r, idx.plantingCost)
    const rawMaintenanceCost = cell(r, idx.maintenanceCost)
    const rawStatus = cell(r, idx.status)
    const note = cell(r, idx.note)
    const sede = cell(r, idx.facility)
    const type = norm(rawType)
    const status = norm(rawStatus) || 'activo'
    const facility = resolveFacilityIdCSV(sede, facilities)

    const problems: string[] = []
    if (!code) problems.push('Columna Codigo: vacío (requerido)')
    else if (code.length > 50) problems.push('Columna Codigo: máximo 50 caracteres')
    else if (seen.has(code.toLowerCase()))
      problems.push(
        `Columna Codigo: "${code}" duplicado, ya existe en el sistema o se repite en el archivo`,
      )
    if (!rawType) problems.push('Columna Tipo: vacío (requerido)')
    else if (!isCropType(type))
      problems.push(
        `Columna Tipo: "${rawType}" no reconocido, esperado: ${CROP_TYPES.map((t) => CROP_TYPE_LABEL[t]).join(', ')}`,
      )
    if (!variety) problems.push('Columna Variedad: vacío (requerido)')
    else if (variety.length > 100) problems.push('Columna Variedad: máximo 100 caracteres')
    if (!area) problems.push('Columna Hectareas: vacío (requerido)')
    else if (!/^\d+(\.\d{1,2})?$/.test(area) || !(Number(area) > 0))
      problems.push(
        `Columna Hectareas: "${area}" debe ser un número mayor a 0, con punto y hasta 2 decimales`,
      )
    else if (Number(area) >= 1e8) problems.push('Columna Hectareas: el valor es demasiado grande')
    if (!date) problems.push('Columna Siembra: vacío (requerido)')
    else if (!isRealDate(date)) problems.push(`Columna Siembra: "${date}" debe ser YYYY-MM-DD`)
    else if (date > today) problems.push('Columna Siembra: no puede ser una fecha futura')
    const moneyProblem = (col: string, raw: string): number | null => {
      if (!raw) {
        problems.push(`Columna ${col}: vacío (requerido). Escribe 0 si no tuvo costo`)
        return null
      }
      const n = parseDecimalInput(raw)
      if (n === null || n < 0 || n > DECIMAL_LIMITS.money) {
        problems.push(
          `Columna ${col}: "${raw}" debe ser un número mayor o igual a 0, con hasta 2 decimales`,
        )
        return null
      }
      return n
    }
    const plantingCost = moneyProblem('CostoSiembra', rawPlantingCost)
    const maintenanceCost = moneyProblem('CostoMantenimiento', rawMaintenanceCost)
    if (rawStatus && !isCropStatus(status))
      problems.push(
        `Columna Estado: "${rawStatus}" no reconocido, esperado: ${CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]).join(', ')}`,
      )
    if (note.length > 2000) problems.push('Columna Notas: máximo 2000 caracteres')
    if (sede && facility === null)
      problems.push(`Columna Sede: "${sede}" no coincide con ninguna sede`)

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
        area,
        date,
        rawPlantingCost,
        rawMaintenanceCost,
        isCropStatus(status) ? CROP_STATUS_LABEL[status] : rawStatus,
        note,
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

/** The file the module exports: same columns the import reads, so it can be imported back. */
export function cropsToCsv(rows: Crop[]): string {
  const head = CSV_HEADERS.join(',')
  const body = rows
    .map((r) =>
      [
        r.code,
        CROP_TYPE_LABEL[r.type],
        r.variety,
        r.area_hectares,
        r.planting_date,
        r.planting_cost ?? '',
        r.maintenance_cost ?? '',
        CROP_STATUS_LABEL[r.status],
        r.note,
      ]
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}
