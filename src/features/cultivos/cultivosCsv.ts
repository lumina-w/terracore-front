import {
  checkFacilityCell,
  checkIdCell,
  checkLocationCell,
  checkNotesCell,
  commaDecimal,
  headerIndex,
  parseCommaDecimal,
  parseMoneyCell,
} from '@/components/shared/importCommon'
import { csvEscape, parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { DECIMAL_LIMITS } from '@/features/produccion/numbers'
import {
  CLOSE_REASONS,
  CLOSE_REASON_LABEL,
  LOSS_CAUSES,
  CROP_STATUSES,
  CROP_STATUS_LABEL,
  CROP_TYPES,
  CROP_TYPE_LABEL,
  CROP_TYPE_PREFIX,
  LEGACY_CROP_TYPES,
  LOSS_CAUSE_LABEL,
  STATUS_BY_REASON,
  isCropType,
  type CloseReason,
  type Crop,
  type CropDraft,
  type CropStatus,
  type LossCause,
  type PartialLoss,
} from '@/features/cultivos/types'

/**
 * Canonical field keys of Cultivos. The CSV subset and order are defined in
 * `CROP_CSV_COLUMNS` below.
 */
export const CROP_FIELD_ORDER = [
  'code',
  'name',
  'type',
  'variety',
  'planting_date',
  'area',
  'planting_cost',
  'maintenance_cost',
  'location',
  'sede',
  'status',
  'close_reason',
  'closed_at',
  'loss_cause',
  'close_note',
  'partial_losses',
  'created_at',
  'note',
  'acciones',
] as const

export type CropFieldKey = (typeof CROP_FIELD_ORDER)[number]
type CropCsvFieldKey = Exclude<CropFieldKey, 'acciones'>

/** The closing note and each loss note take up to 500 characters (backend). */
export const CLOSE_NOTE_MAX = 500

/** One partial loss in its cell: `YYYY-MM-DD|0,00|Causa|Nota`, several joined by `;`. */
export const LOSS_SEPARATOR = ';'
export const LOSS_FIELD_SEPARATOR = '|'

/** The partial losses as the export writes them (a separator inside a note becomes a comma). */
export function lossesToCell(losses: readonly PartialLoss[]): string {
  const clean = (t: string) => t.replace(/[|;]/g, ',').trim()
  return losses
    .map((l) =>
      [l.date, commaDecimal(l.area_hectares), LOSS_CAUSE_LABEL[l.cause], clean(l.note)]
        .join(LOSS_FIELD_SEPARATOR)
        .replace(/\|$/, ''),
    )
    .join(`${LOSS_SEPARATOR} `)
}

type CropCsvColumn = {
  key: CropCsvFieldKey
  header: string
  optional?: true
  exportValue: (crop: Crop, facilityNameById?: Map<string, string>) => string
}

/**
 * Single definition of the Cultivos CSV contract. The template, import guide,
 * parser headers and export all derive their order and labels from this list.
 */
export const CROP_CSV_COLUMNS = [
  { key: 'code', header: 'Identificador único', exportValue: (crop) => crop.code },
  { key: 'name', header: 'Nombre del cultivo', exportValue: (crop) => crop.name },
  { key: 'type', header: 'Tipo de cultivo', exportValue: (crop) => CROP_TYPE_LABEL[crop.type] },
  { key: 'variety', header: 'Variedad', exportValue: (crop) => crop.variety },
  { key: 'planting_date', header: 'Fecha de siembra', exportValue: (crop) => crop.planting_date },
  { key: 'area', header: 'Área sembrada', exportValue: (crop) => commaDecimal(crop.area_hectares) },
  {
    key: 'planting_cost',
    header: 'Costo de siembra',
    exportValue: (crop) => commaDecimal(crop.planting_cost),
  },
  {
    key: 'maintenance_cost',
    header: 'Costo de mantenimiento',
    exportValue: (crop) => commaDecimal(crop.maintenance_cost),
  },
  { key: 'location', header: 'Ubicación', exportValue: (crop) => crop.location },
  {
    key: 'sede',
    header: 'Sede',
    exportValue: (crop, facilityNameById) =>
      (crop.facility && facilityNameById?.get(crop.facility)) || '',
  },
  {
    key: 'status',
    header: 'Estado',
    optional: true,
    exportValue: (crop) => CROP_STATUS_LABEL[crop.status],
  },
  {
    key: 'close_reason',
    header: 'Motivo de cierre',
    optional: true,
    exportValue: (crop) => (crop.close_reason ? CLOSE_REASON_LABEL[crop.close_reason] : ''),
  },
  {
    key: 'closed_at',
    header: 'Fecha de cierre',
    optional: true,
    exportValue: (crop) => crop.closed_at ?? '',
  },
  {
    key: 'loss_cause',
    header: 'Causa de pérdida',
    optional: true,
    exportValue: (crop) => (crop.loss_cause ? LOSS_CAUSE_LABEL[crop.loss_cause] : ''),
  },
  {
    key: 'close_note',
    header: 'Nota de cierre',
    optional: true,
    exportValue: (crop) => crop.close_note,
  },
  {
    key: 'partial_losses',
    header: 'Área perdida',
    optional: true,
    exportValue: (crop) => lossesToCell(crop.partial_losses),
  },
  {
    key: 'created_at',
    header: 'Fecha de creación',
    optional: true,
    exportValue: (crop) => crop.created_at ?? '',
  },
  { key: 'note', header: 'Notas del cultivo', optional: true, exportValue: (crop) => crop.note },
] as const satisfies readonly CropCsvColumn[]

/** The template, preview, guide and export use this exact 18-column order. */
export const CSV_HEADERS = CROP_CSV_COLUMNS.map((column) => column.header)
export const CROP_OPTIONAL_COLS: string[] = CROP_CSV_COLUMNS.filter(
  (column) => 'optional' in column && column.optional,
).map((column) => column.header)
export const CSV_EXPORT_HEADERS = CSV_HEADERS

const templateRow = (values: Partial<Record<CropCsvFieldKey, string>>) =>
  CROP_CSV_COLUMNS.map((column) => values[column.key] ?? '')

/** Reads a PerdidasParciales cell: the losses, or the reasons it cannot be read. */
export function parseLossesCell(
  raw: string,
  { plantingDate = '', today }: { plantingDate?: string; today: string },
): { losses: PartialLoss[]; problems: string[] } {
  const losses: PartialLoss[] = []
  const problems: string[] = []
  const parts = raw
    .split(LOSS_SEPARATOR)
    .map((p) => p.trim())
    .filter(Boolean)
  parts.forEach((part, i) => {
    const label = `Columna PerdidasParciales, pérdida ${i + 1}`
    const [date = '', area = '', cause = '', ...note] = part
      .split(LOSS_FIELD_SEPARATOR)
      .map((x) => x.trim())
    const key = LOSS_CAUSES.find(
      (c) => norm(LOSS_CAUSE_LABEL[c]) === norm(cause) || c === norm(cause),
    )
    const hectares = parseCommaDecimal(area)
    const text = note.join(', ')
    if (!isRealDate(date)) problems.push(`${label}: la fecha "${date}" debe ser YYYY-MM-DD`)
    else if (date > today) problems.push(`${label}: la fecha no puede ser futura`)
    else if (plantingDate && date < plantingDate)
      problems.push(`${label}: no puede ser anterior a la siembra`)
    if (hectares === null || !(hectares > 0))
      problems.push(`${label}: "${area}" debe ser un área mayor a 0, con coma y hasta 2 decimales`)
    if (!key)
      problems.push(
        `${label}: causa "${cause}" no reconocida. Esperado: ${LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c]).join(', ')}`,
      )
    if (text.length > CLOSE_NOTE_MAX)
      problems.push(`${label}: la nota admite ${CLOSE_NOTE_MAX} caracteres`)
    if (key && hectares !== null && hectares > 0 && isRealDate(date))
      losses.push({ date, area_hectares: hectares.toFixed(2), cause: key, note: text })
  })
  return { losses, problems }
}

/** What an import row carries besides the draft: the cycle as it stands. */
export type CropImportRow = CropDraft &
  Partial<Pick<Crop, 'close_reason' | 'closed_at' | 'loss_cause' | 'close_note' | 'partial_losses'>>

export const CSV_REQUIRED_HEADERS = CSV_HEADERS.filter((h) => !CROP_OPTIONAL_COLS.includes(h))

export const CROP_NOTE_MAX = 2000

/** The backend crop `location` takes 100 characters, less than the other modules. */
export const CROP_LOCATION_MAX = 100

const ID_PREFIXES = Object.values(CROP_TYPE_PREFIX)

/** "Descargar plantilla": the import columns and two rows that pass `parseCropsCsv`. */
export function cropCsvTemplate(facilityNames: string[] = []) {
  const sede = facilityNames[0] ?? ''
  return {
    filename: 'plantilla-cultivos.csv',
    headers: CSV_HEADERS,
    rows: [
      templateRow({
        code: 'FRU-001',
        name: 'Plátano',
        type: 'Frutales',
        variety: 'Hartón',
        planting_date: '2026-01-15',
        area: '2,50',
        planting_cost: '450000',
        maintenance_cost: '120000',
        location: 'Lote 3',
        sede,
        status: 'Activo',
        partial_losses: '2026-03-02|0,25|Plaga o enfermedad|Sigatoka en la orilla',
        note: 'Lote de la ladera norte',
      }),
      templateRow({
        code: 'BEB-001',
        name: 'Cacao',
        type: 'Cultivos para bebidas',
        variety: 'CCN-51',
        planting_date: '2025-11-02',
        area: '1,75',
        planting_cost: '0',
        maintenance_cost: '0',
        location: 'Ladera norte',
        sede,
        status: 'Otro',
        close_reason: 'Renovación o erradicación',
        closed_at: '2026-02-10',
      }),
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
  code: ['Identificador único', 'ID', 'code'],
  name: ['Nombre del cultivo', 'Nombre', 'name'],
  type: ['Tipo de cultivo', 'Tipo', 'type'],
  variety: ['Variedad', 'variety'],
  date: ['Fecha de siembra', 'Siembra', 'Fecha siembra', 'planting_date'],
  area: ['Área sembrada', 'Hectareas', 'Área', 'area_hectares'],
  location: ['Ubicación', 'Ubicacion', 'location'],
  facility: ['Sede', 'facility'],
  status: ['Estado', 'status'],
  note: ['Notas del cultivo', 'Notas', 'Nota', 'note'],
  plantingCost: ['Costo de siembra', 'Costo siembra', 'CostoSiembra', 'planting_cost'],
  maintenanceCost: [
    'Costo de mantenimiento',
    'Costo mant.',
    'Costo mantenimiento',
    'CostoMantenimiento',
    'CostoCiclo',
    'maintenance_cost',
  ],
  closeReason: ['Motivo de cierre', 'MotivoCierre', 'close_reason'],
  closedAt: ['Fecha de cierre', 'Cierre', 'FechaCierre', 'closed_at'],
  lossCause: ['Causa de pérdida', 'Causa pérdida', 'CausaPerdida', 'loss_cause'],
  closeNote: ['Nota de cierre', 'NotasCierre', 'close_note'],
  losses: ['Área perdida', 'Pérdidas parciales', 'PerdidasParciales', 'partial_losses'],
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
  /** Defaults to today in Bogotá; tests pin it. */
  today?: string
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
  { existingCodes = [], facilities = [], today = todayInBogota() }: ParseCropsOptions = {},
): CsvParseResult<CropImportRow> {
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
    status: col('status'),
    note: col('note'),
    plantingCost: col('plantingCost'),
    maintenanceCost: col('maintenanceCost'),
    closeReason: col('closeReason'),
    closedAt: col('closedAt'),
    lossCause: col('lossCause'),
    closeNote: col('closeNote'),
    losses: col('losses'),
  }

  const errors: string[] = []
  if (idx.code < 0) errors.push("Falta columna 'Identificador único'.")
  if (idx.name < 0) errors.push("Falta columna 'Nombre del cultivo'.")
  if (idx.type < 0) errors.push("Falta columna 'Tipo de cultivo'.")
  if (idx.variety < 0) errors.push("Falta columna 'Variedad'.")
  if (idx.date < 0) errors.push("Falta columna 'Fecha de siembra'.")
  if (idx.area < 0) errors.push("Falta columna 'Área sembrada'.")
  if (idx.plantingCost < 0) errors.push("Falta columna 'Costo de siembra'.")
  if (idx.maintenanceCost < 0) errors.push("Falta columna 'Costo de mantenimiento'.")
  if (idx.location < 0) errors.push("Falta columna 'Ubicación'.")
  if (errors.length > 0) return { rows: [], errors }

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const seen = new Set(existingCodes.map((c) => c.trim()))
  const rows: CsvPreviewRow<CropImportRow>[] = []

  table.slice(1).forEach((r, i) => {
    const code = cell(r, idx.code)
    const rawName = cell(r, idx.name)
    const rawType = cell(r, idx.type)
    const variety = cell(r, idx.variety)
    const date = cell(r, idx.date)
    const area = cell(r, idx.area)
    const location = cell(r, idx.location)
    const sede = cell(r, idx.facility)
    const rawStatus = cell(r, idx.status)
    const note = cell(r, idx.note)
    const rawPlantingCost = cell(r, idx.plantingCost)
    const rawMaintenanceCost = cell(r, idx.maintenanceCost)
    // A comma is the decimal separator ("2,50"), as everywhere in the import.
    const hectares = area ? parseCommaDecimal(area) : null
    const rawReason = cell(r, idx.closeReason)
    const closedAt = cell(r, idx.closedAt)
    const rawCause = cell(r, idx.lossCause)
    const closeNote = cell(r, idx.closeNote)
    const rawLosses = cell(r, idx.losses)
    // Plátano, Cacao, Maíz and Café were types before the categories: an old file
    // still reads, with the old type as the name when the row has none.
    const legacy = LEGACY_CROP_TYPES[norm(rawType)]
    const type = legacy ? legacy.type : (TYPE_BY_LABEL.get(norm(rawType)) ?? norm(rawType))
    const name = rawName || legacy?.name || ''
    const sedeCheck = checkFacilityCell(sede, facilities, 'la del cultivo')
    const facility = sedeCheck.id ?? null

    const problems: string[] = []
    const idError = checkIdCell(code, {
      prefixes: ID_PREFIXES,
      expected: isCropType(type) ? CROP_TYPE_PREFIX[type] : undefined,
      expectedFrom: isCropType(type) ? ['tipo', CROP_TYPE_LABEL[type]] : undefined,
      seen,
    })
    if (idError) problems.push(idError)
    if (!name) problems.push('Columna Nombre del cultivo: vacío (requerido)')
    else if (name.length > 100) problems.push('Columna Nombre del cultivo: máximo 100 caracteres')
    if (!rawType) problems.push('Columna Tipo de cultivo: vacío (requerido)')
    else if (!isCropType(type))
      problems.push(
        `Columna Tipo de cultivo: "${rawType}" no reconocido, esperado: ${CROP_TYPES.map((t) => CROP_TYPE_LABEL[t]).join(', ')}`,
      )
    if (!variety) problems.push('Columna Variedad: vacío (requerido)')
    else if (variety.length > 100) problems.push('Columna Variedad: máximo 100 caracteres')
    if (!date) problems.push('Columna Siembra: vacío (requerido)')
    else if (!isRealDate(date)) problems.push(`Columna Siembra: "${date}" debe ser YYYY-MM-DD`)
    else if (date > today) problems.push('Columna Siembra: no puede ser una fecha futura')
    if (!area) problems.push('Columna Área sembrada: vacío (requerido)')
    else if (hectares === null || !(hectares > 0))
      problems.push(
        `Columna Área sembrada: "${area}" debe ser un número mayor a 0, con coma y hasta 2 decimales, como 2,50`,
      )
    else if (hectares >= 1e8) problems.push('Columna Área sembrada: el valor es demasiado grande')
    for (const error of [
      checkLocationCell(location, CROP_LOCATION_MAX),
      sedeCheck.error,
      checkNotesCell(note, CROP_NOTE_MAX),
    ])
      if (error) problems.push(error)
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
    const reason = rawReason
      ? CLOSE_REASONS.find(
          (c) => norm(CLOSE_REASON_LABEL[c]) === norm(rawReason) || c === norm(rawReason),
        )
      : null
    const status = rawStatus
      ? CROP_STATUSES.find(
          (s) => norm(CROP_STATUS_LABEL[s]) === norm(rawStatus) || s === norm(rawStatus),
        )
      : null
    const cause = rawCause
      ? LOSS_CAUSES.find(
          (c) => norm(LOSS_CAUSE_LABEL[c]) === norm(rawCause) || c === norm(rawCause),
        )
      : null
    if (rawStatus && !status)
      problems.push(
        `Columna Estado: "${rawStatus}" no reconocido. Esperado: ${CROP_STATUSES.map((s) => CROP_STATUS_LABEL[s]).join(', ')}`,
      )
    if (rawReason && !reason)
      problems.push(
        `Columna MotivoCierre: "${rawReason}" no reconocido. Esperado: ${CLOSE_REASONS.map((c) => CLOSE_REASON_LABEL[c]).join(', ')}`,
      )
    if (reason && status && status !== STATUS_BY_REASON[reason])
      problems.push(
        `Columna Estado: con motivo "${CLOSE_REASON_LABEL[reason]}" el estado debe ser "${CROP_STATUS_LABEL[STATUS_BY_REASON[reason]]}"`,
      )
    if (reason) {
      if (!closedAt) problems.push('Columna FechaCierre: vacía. Un ciclo cerrado necesita su fecha')
      else if (!isRealDate(closedAt))
        problems.push(`Columna FechaCierre: "${closedAt}" debe ser YYYY-MM-DD`)
      else if (closedAt > today) problems.push('Columna FechaCierre: no puede ser una fecha futura')
      else if (isRealDate(date) && closedAt < date)
        problems.push('Columna FechaCierre: no puede ser anterior a la siembra')
      if (reason === 'perdida_total' && !cause)
        problems.push(
          `Columna CausaPerdida: ${rawCause ? `"${rawCause}" no reconocida` : 'vacía'}. Una pérdida total necesita una de: ${LOSS_CAUSES.map((c) => LOSS_CAUSE_LABEL[c]).join(', ')}`,
        )
      if (reason !== 'perdida_total' && rawCause)
        problems.push('Columna CausaPerdida: solo va con el motivo Pérdida total')
      if (reason === 'otro' && !closeNote)
        problems.push('Columna NotasCierre: vacía. El motivo Otro necesita una nota')
    } else if (closedAt || rawCause || closeNote) {
      problems.push(
        'Columna MotivoCierre: vacía. FechaCierre, CausaPerdida y NotasCierre solo van con un motivo',
      )
    }
    if (closeNote.length > CLOSE_NOTE_MAX)
      problems.push(`Columna NotasCierre: máximo ${CLOSE_NOTE_MAX} caracteres`)
    const { losses, problems: lossProblems } = parseLossesCell(rawLosses, {
      plantingDate: isRealDate(date) ? date : '',
      today,
    })
    problems.push(...lossProblems)
    const lost = losses.reduce((sum, l) => sum + Number(l.area_hectares), 0)
    if (hectares !== null && losses.length > 0 && lost >= hectares)
      problems.push('Columna PerdidasParciales: las pérdidas suman el área sembrada o más')

    const plantingCost = money('Costo de siembra', rawPlantingCost)
    const maintenanceCost = money('Costo de mantenimiento', rawMaintenanceCost)

    const ok = problems.length === 0
    if (ok) seen.add(code)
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
        hectares !== null ? commaDecimal(hectares.toFixed(2)) : area,
        rawPlantingCost,
        rawMaintenanceCost,
        location,
        sede ? sedeCheck.label : '',
        status
          ? CROP_STATUS_LABEL[status]
          : reason
            ? CROP_STATUS_LABEL[STATUS_BY_REASON[reason]]
            : rawStatus,
        reason ? CLOSE_REASON_LABEL[reason] : rawReason,
        closedAt,
        cause ? LOSS_CAUSE_LABEL[cause] : rawCause,
        closeNote,
        rawLosses,
        note,
      ],
      data: ok
        ? {
            code,
            type: type as CropDraft['type'],
            name,
            variety,
            area_hectares: (hectares ?? 0).toFixed(2),
            planting_date: date,
            planting_cost: String(plantingCost),
            maintenance_cost: String(maintenanceCost),
            location,
            facility,
            note,
            ...(status ? { status: status as CropStatus } : {}),
            ...(reason
              ? {
                  close_reason: reason as CloseReason,
                  closed_at: closedAt,
                  loss_cause: (cause ?? '') as LossCause | '',
                  close_note: closeNote,
                }
              : {}),
            ...(losses.length > 0 ? { partial_losses: losses } : {}),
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
      CROP_CSV_COLUMNS.map((column) => column.exportValue(r, facilityNameById))
        .map(csvEscape)
        .join(','),
    )
    .join('\n')
  return head + '\n' + body
}
