import { parseCommaDecimal } from '@/components/shared/importCommon'
// The pure parser lives next to the modal that uses it, so tests import it directly.
/* eslint-disable react-refresh/only-export-components */
import { useMemo } from 'react'
import { CsvImportModal, type CsvImportOutcome } from '@/components/shared/CsvImportModal'
import { headerIndex, parseMoneyCell } from '@/components/shared/importCommon'
import type { Insumo } from '@/features/insumos/types'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { toQtyString } from '@/lib/quantity'
import { localToday } from '@/features/salud-animal/doseStatus'
import {
  VAC_COLUMNS,
  VAC_NOTES_MAX,
  VAC_REQUIRED_COLS,
  VAC_STATUS_OPTIONS,
  VAC_TYPE_OPTIONS,
  vacImportSpecs,
  vacSharedColumns,
} from '@/features/salud-animal/importSpecs'
import type { VacunaImportRow } from '@/features/salud-animal/saludService'
import { DOSE_UNITS } from '@/features/salud-animal/types'

/** An animal the file may name (or identify by code); its facility picks the right vaccine supply. */
export interface VacImportAnimal {
  code: string
  name?: string
  facility?: string | null
  /** Day it left the herd: no event can be dated after it. */
  exitedAt?: string | null
}

/** A user the Veterinario column may name or identify by email. */
export interface VacImportVet {
  id: string
  name: string
  email?: string
  position?: string
}

export interface VacImportContext {
  animals: VacImportAnimal[]
  insumos: Insumo[]
  vets?: VacImportVet[]
  /** YYYY-MM-DD; defaults to the local calendar day. */
  today?: string
}

type Column = (typeof VAC_COLUMNS)[number]

/** Spellings each column is read under: the current name, the pre-reorder one and the API field. */
const HEADER_NAMES: Record<Column, string[]> = {
  'Animal (nombre e identificador)': ['Animal (nombre e identificador)', 'Animal', 'animal_code'],
  'Tipo de evento': ['Tipo de evento', 'Tipo', 'event_type'],
  'Vacuna o medicamento': ['Vacuna o medicamento', 'Vacuna', 'Medicamento', 'vaccine_name'],
  Sede: ['Sede', 'facility_name'],
  Ubicación: ['Ubicación', 'location'],
  'Lote del medicamento': ['Lote del medicamento', 'Lote', 'batch_lot'],
  Hallazgos: ['Hallazgos', 'findings'],
  'Estado nuevo': ['Estado nuevo', 'health_status_after'],
  'Fecha de aplicación': ['Fecha de aplicación', 'Aplicada', 'Fecha_aplicacion', 'applied_at'],
  'Fecha de la próxima dosis': [
    'Fecha de la próxima dosis',
    'Próxima dosis',
    'Fecha_vencimiento',
    'expires_at',
  ],
  'Dosis aplicada': ['Dosis aplicada', 'Dosis', 'dose'],
  Unidad: ['Unidad', 'unit'],
  'Resultado del tratamiento': ['Resultado del tratamiento', 'Resultado', 'result'],
  Costo: ['Costo', 'treatment_cost'],
  'Próxima dosis aplicada': ['Próxima dosis aplicada', 'Proxima_aplicada', 'next_dose_applied'],
  'Notas del evento': ['Notas del evento', 'Notas', 'Nota', 'notes'],
  Veterinario: ['Veterinario', 'Responsable', 'responsible'],
  'Horas de trabajo': ['Horas de trabajo', 'Horas trabajadas', 'hours_worked'],
  'Fecha de creación': ['Fecha de creación', 'Fecha creación', 'created_at'],
  'Hora de la próxima dosis': ['Hora de la próxima dosis', 'Hora próxima dosis'],
  'Costo por unidad de la dosis': ['Costo por unidad de la dosis', 'Costo/u dosis'],
}

const RESULT_TO_API: Record<string, 'exitoso' | 'reaccion'> = {
  exitoso: 'exitoso',
  reaccion: 'reaccion',
  'reaccion adversa': 'reaccion',
}

const TYPE_TO_API: Record<string, VacunaImportRow['event_type']> = {
  vacunacion: 'vacunacion',
  vacuna: 'vacunacion',
  tratamiento: 'tratamiento',
  revision: 'revision',
  'cambio de estado': 'cambio_estado',
  'cambio de estado de salud': 'cambio_estado',
  cambio_estado: 'cambio_estado',
}

const STATUS_TO_API: Record<string, string> = {
  saludable: 'sano',
  sano: 'sano',
  enfermo: 'enfermo',
  'en tratamiento': 'en_tratamiento',
  cuarentena: 'cuarentena',
}

const YES = ['si', 'true', '1', 'yes']
const NO = ['', 'no', 'false', '0']
const NOTES_MAX = VAC_NOTES_MAX

/** Case, accents and surrounding spaces do not tell two names apart. */
const norm = (s: string) =>
  s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ')

/** ml and cc are the same volume. */
const unitKey = (u: string) => {
  const k = norm(u)
  return k === 'cc' ? 'ml' : k
}

function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

/**
 * The Vacuna supply a row refers to: same name in category Vacuna, preferring one in the
 * animal's facility, then the one with the most stock.
 */
function findVaccineSupply(
  name: string,
  facility: string | null | undefined,
  insumos: Insumo[],
): Insumo | undefined {
  const key = norm(name)
  const matches = insumos.filter((i) => i.categoria === 'Vacuna' && norm(i.nombre) === key)
  const local = facility ? matches.filter((i) => i.facility === facility) : []
  const pool = local.length > 0 ? local : matches
  return [...pool].sort((a, b) => b.cantidad - a.cantidad)[0]
}

/** Distinct names of the vaccines in Insumos, for the spec table. */
export function vaccineSupplyNames(insumos: Insumo[]): string[] {
  const seen = new Map<string, string>()
  for (const i of insumos) {
    if (i.categoria === 'Vacuna' && !seen.has(norm(i.nombre))) seen.set(norm(i.nombre), i.nombre)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'es'))
}

/**
 * Checks an uploaded file row by row. An ok row's `data` is what
 * `POST /health/vaccines/import/` takes; empty optional values are left out so the
 * backend applies its defaults instead of refusing a blank string.
 */
export function parseVacunasCsv(
  text: string,
  { animals, insumos, vets = [], today = localToday() }: VacImportContext,
): CsvParseResult<VacunaImportRow> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const header = table[0]
  const idx = Object.fromEntries(
    VAC_COLUMNS.map((c) => [c, headerIndex(header, ...(HEADER_NAMES[c] ?? [c]))]),
  ) as Record<Column, number>
  const errors = VAC_COLUMNS.filter((c) => VAC_REQUIRED_COLS.includes(c) && idx[c] < 0).map(
    (c) => `Falta columna '${c}'.`,
  )
  if (errors.length > 0) return { rows: [], errors }

  const animalByCode = new Map(animals.map((a) => [a.code.trim().toLowerCase(), a]))
  const animalsByName = new Map<string, VacImportAnimal[]>()
  for (const a of animals) {
    const k = norm(a.name ?? '')
    if (k) animalsByName.set(k, [...(animalsByName.get(k) ?? []), a])
  }
  const allowedUnits = new Set(DOSE_UNITS.map(unitKey))
  const seen = new Map<string, number>()
  const rows: CsvPreviewRow<VacunaImportRow>[] = []

  table.slice(1).forEach((r, i) => {
    const line = i + 2
    const cell = (c: Column) => (idx[c] >= 0 ? (r[idx[c]] ?? '').trim() : '')
    const animalRaw = cell('Animal (nombre e identificador)')
    const typeRaw = cell('Tipo de evento')
    const vaccineRaw = cell('Vacuna o medicamento')
    const applied = cell('Fecha de aplicación')
    const sedeRaw = cell('Sede')
    const locationRaw = cell('Ubicación')
    const expires = cell('Fecha de la próxima dosis')
    const doseRaw = cell('Dosis aplicada')
    const unitRaw = cell('Unidad')
    const loteRaw = cell('Lote del medicamento')
    const resultRaw = cell('Resultado del tratamiento')
    const costRaw = cell('Costo')
    const nextAppliedRaw = cell('Próxima dosis aplicada')
    const findings = cell('Hallazgos')
    const statusRaw = cell('Estado nuevo')
    const notes = cell('Notas del evento')
    const vetRaw = cell('Veterinario')
    const hoursRaw = cell('Horas de trabajo')

    const problems: string[] = []
    const hints: string[] = VAC_COLUMNS.map(() => '')

    const eventType = TYPE_TO_API[norm(typeRaw)]
    if (!typeRaw) problems.push('Columna Tipo de evento: vacío (requerido)')
    else if (!eventType)
      problems.push(
        `Columna Tipo de evento: "${typeRaw}" no reconocido: esperado: ${VAC_TYPE_OPTIONS.join(', ')}`,
      )
    const isVac = eventType === 'vacunacion'
    const withProduct = isVac || eventType === 'tratamiento'

    const namedAnimals = animalRaw ? (animalsByName.get(norm(animalRaw)) ?? []) : []
    const animal =
      namedAnimals.length === 1
        ? namedAnimals[0]
        : namedAnimals.length === 0
          ? animalByCode.get(animalRaw.toLowerCase())
          : undefined
    if (!animalRaw) problems.push('Columna Animal (nombre e identificador): vacío (requerido)')
    else if (namedAnimals.length > 1)
      problems.push(
        `Columna Animal (nombre e identificador): hay ${namedAnimals.length} animales llamados "${animalRaw}" (${namedAnimals.map((a) => a.code).join(', ')}). Cambia el nombre de uno para poder enlazarlo`,
      )
    else if (!animal)
      problems.push(`Columna Animal (nombre e identificador): "${animalRaw}" no existe en tu finca`)
    else if (animal.code.toLowerCase() !== animalRaw.toLowerCase())
      hints[VAC_COLUMNS.indexOf('Animal (nombre e identificador)')] = animal.code

    // A vaccination names a vaccine registered in Insumos; a treatment, any medication.
    const supply =
      isVac && vaccineRaw ? findVaccineSupply(vaccineRaw, animal?.facility, insumos) : undefined
    if (withProduct && !vaccineRaw) problems.push('Columna Vacuna o medicamento: vacío (requerido)')
    else if (isVac && !supply)
      problems.push(
        `Columna Vacuna o medicamento: "${vaccineRaw}" no existe en Insumos con categoría Vacuna. Regístrala primero en Insumos`,
      )
    else if (supply?.id) hints[VAC_COLUMNS.indexOf('Vacuna o medicamento')] = supply.id

    if (!applied) problems.push('Columna Fecha de aplicación: vacío (requerido)')
    else if (!isRealDate(applied))
      problems.push(
        `Columna Fecha de aplicación: "${applied}" no es una fecha válida (formato: YYYY-MM-DD)`,
      )
    else if (applied > today)
      problems.push(
        `Columna Fecha de aplicación: "${applied}" es una fecha futura: el evento no puede ser posterior a hoy`,
      )
    else if (animal?.exitedAt && applied > animal.exitedAt.slice(0, 10))
      problems.push(
        `Columna Fecha de aplicación: "${applied}" es posterior a la salida del animal del hato (${animal.exitedAt.slice(0, 10)})`,
      )

    if (expires && !isRealDate(expires))
      problems.push(
        `Columna Fecha de la próxima dosis: "${expires}" no es una fecha válida (formato: YYYY-MM-DD)`,
      )

    const dose = doseRaw ? parseCommaDecimal(doseRaw, 3) : null
    if (withProduct && !doseRaw) problems.push('Columna Dosis aplicada: vacío (requerido)')
    else if (doseRaw && dose === null)
      problems.push(
        `Columna Dosis aplicada: "${doseRaw}" debe ser un número con máximo 3 decimales`,
      )

    if (withProduct && !unitRaw) problems.push('Columna Unidad: vacío (requerido)')
    else if (unitRaw && !allowedUnits.has(unitKey(unitRaw)))
      problems.push(
        `Columna Unidad: "${unitRaw}" no reconocida: esperado: ${DOSE_UNITS.join(', ')}`,
      )

    const result = RESULT_TO_API[norm(resultRaw)]
    if (withProduct && !resultRaw)
      problems.push('Columna Resultado del tratamiento: vacío (requerido)')
    else if (resultRaw && !result)
      problems.push(
        `Columna Resultado del tratamiento: "${resultRaw}" no reconocido: esperado: exitoso o reacción`,
      )

    if (eventType === 'revision' && !findings)
      problems.push('Columna Hallazgos: vacío (requerido en una revisión)')

    const status = STATUS_TO_API[norm(statusRaw)]
    if (eventType === 'cambio_estado' && !statusRaw)
      problems.push('Columna Estado nuevo: vacío (requerido en un cambio de estado)')
    else if (statusRaw && !status)
      problems.push(
        `Columna Estado nuevo: "${statusRaw}" no reconocido: esperado: ${VAC_STATUS_OPTIONS.join(', ')}`,
      )

    if (loteRaw.length > 100) problems.push('Columna Lote del medicamento: máximo 100 caracteres')

    const cost = parseMoneyCell(costRaw, 'Costo')
    if ('error' in cost) problems.push(cost.error)

    const nextAppliedKey = norm(nextAppliedRaw)
    const nextAppliedOk = YES.includes(nextAppliedKey) || NO.includes(nextAppliedKey)
    if (!nextAppliedOk)
      problems.push(
        `Columna Fecha de la próxima dosis aplicada: "${nextAppliedRaw}" no reconocido: esperado: Sí o No`,
      )

    const vetKey = norm(vetRaw)
    const vetByEmail = vetRaw
      ? vets.find((v) => v.id === vetRaw.trim() || (v.email && norm(v.email) === vetKey))
      : undefined
    const vetsNamed =
      vetRaw && !vetByEmail
        ? vets.filter(
            (v) =>
              norm(v.name) === vetKey ||
              (v.position && norm(`${v.name} - ${v.position}`) === vetKey),
          )
        : []
    const vet = vetByEmail ?? (vetsNamed.length === 1 ? vetsNamed[0] : undefined)
    if (vetRaw && vetsNamed.length > 1)
      problems.push(
        `Columna Veterinario: hay ${vetsNamed.length} usuarios llamados "${vetRaw}". Escribe su correo para distinguirlos`,
      )
    else if (vetRaw && !vet)
      problems.push(`Columna Veterinario: "${vetRaw}" no es un usuario de tu finca`)
    else if (!vetRaw) problems.push('Columna Veterinario: vacío (requerido)')

    const hours = hoursRaw ? parseCommaDecimal(hoursRaw, 2) : null
    if (!hoursRaw) problems.push('Columna Horas de trabajo: vacío (requerido)')
    else if (hours === null || hours < 0)
      problems.push(
        'Columna Horas de trabajo: debe ser un número mayor o igual a 0 con máximo 2 decimales',
      )

    if (notes.length > NOTES_MAX)
      problems.push(`Columna Notas del evento: máximo ${NOTES_MAX} caracteres`)

    if (animalRaw && applied) {
      const animalKey = (animal?.code ?? animalRaw).toLowerCase()
      const key = `${animalKey}|${eventType}|${norm(vaccineRaw)}|${norm(findings)}|${applied}`
      const first = seen.get(key)
      if (first) problems.push(`Fila duplicada de la línea ${first} en el mismo archivo`)
      else seen.set(key, line)
    }

    const ok = problems.length === 0
    let data: VacunaImportRow | undefined
    if (ok && animal && eventType && vet && hours !== null && 'value' in cost) {
      data = {
        animal_code: animal.code,
        event_type: eventType,
        vaccine_name: withProduct ? (supply?.nombre ?? vaccineRaw) : '',
        applied_at: applied,
        expires_at: withProduct && expires ? expires : null,
        next_dose_applied: YES.includes(nextAppliedKey),
        treatment_cost: String(cost.value),
        responsible: vet.id,
        hours_worked: toQtyString(hours),
      }
      if (withProduct && dose !== null) data.dose = toQtyString(dose)
      if (withProduct && unitRaw) data.unit = unitRaw.toLowerCase()
      if (withProduct && result) data.result = result
      if (sedeRaw) data.facility_name = sedeRaw
      if (locationRaw) data.location = locationRaw
      if (loteRaw) data.batch_lot = loteRaw
      if (eventType === 'revision') data.findings = findings
      if (eventType === 'cambio_estado' && status) data.health_status_after = status
      if (notes) data.notes = notes
    }

    rows.push({
      line,
      ok,
      error: problems.join('; '),
      cells: VAC_COLUMNS.map((column) => cell(column as Column)),
      hints,
      data,
    })
  })

  return { rows, errors: [] }
}

/** Template rows: one per example, with a real animal and vaccine when there are any. */
function templateRows(animals: VacImportAnimal[], vaccineNames: string[]): string[][] {
  const animal = animals[0]?.name || animals[0]?.code || 'Lola'
  const vaccine = vaccineNames[0] ?? 'Aftosa'
  const ex = (v: Partial<Record<Column, string>>) => VAC_COLUMNS.map((c) => v[c] ?? '')
  return [
    ex({
      'Animal (nombre e identificador)': animal,
      'Tipo de evento': 'Vacunación',
      'Vacuna o medicamento': vaccine,
      'Fecha de aplicación': '2025-03-14',
      Sede: 'Finca principal',
      Ubicación: 'Potrero 1',
      'Fecha de la próxima dosis': '2026-03-14',
      'Dosis aplicada': '2',
      Unidad: 'ml',
      'Resultado del tratamiento': 'exitoso',
      'Próxima dosis aplicada': 'No',
      Veterinario: 'Ana Gómez',
      Costo: '25000',
      'Fecha de creación': '2026-11-17',
      Código: 'VAC-001',
      'Hora de la próxima dosis': '08:30',
      'Horas de trabajo': '2',
      'Aplicada por': 'Ana Gómez',
      'Insumo usado': 'Ivermectina',
      'Cantidad descontada': '2',
      'Insumo de dosis': 'Aftosa',
      'Costo total': '50000',
      'Fecha próxima aplicada': '2026-03-14',
      'Registro próxima dosis': 'VAC-002',
      'Cantidad usada dosis': '2',
      'Cantidad dosis': '2',
      'Unidad insumo dosis': 'ml',
      'Costo por unidad de la dosis': '12500',
      'Movimiento dosis': 'MOV-001',
      'Costo producto': '25000',
      'Estado anterior': 'Saludable',
      'Próxima vencida': 'No',
      'Próxima por vencer': 'No',
      'Notas del evento': 'Sin novedad',
      'Lote del medicamento': 'L-2025-03',
    }),
    ex({
      'Animal (nombre e identificador)': animal,
      'Tipo de evento': 'Tratamiento',
      'Vacuna o medicamento': 'Ivermectina',
      'Fecha de aplicación': '2025-06-02',
      'Dosis aplicada': '10',
      Unidad: 'ml',
      'Resultado del tratamiento': 'exitoso',
      Veterinario: 'Ana Gómez',
      'Horas de trabajo': '1',
      Costo: '0',
      'Fecha de creación': '2026-11-17',
      'Notas del evento': 'Desparasitación',
    }),
    ex({
      'Animal (nombre e identificador)': animal,
      'Tipo de evento': 'Revisión',
      'Fecha de aplicación': '2025-07-10',
      Costo: '0',
      Veterinario: 'Ana Gómez',
      'Horas de trabajo': '0,5',
      'Fecha de creación': '2026-11-17',
      Hallazgos: 'Cojera leve',
    }),
    ex({
      'Animal (nombre e identificador)': animal,
      'Tipo de evento': 'Cambio de estado',
      'Fecha de aplicación': '2025-07-10',
      Costo: '0',
      Veterinario: 'Ana Gómez',
      'Horas de trabajo': '0,5',
      'Fecha de creación': '2026-11-17',
      'Estado nuevo': 'En tratamiento',
    }),
  ]
}

export function VacunasImportModal({
  animals,
  insumos,
  vets = [],
  onCancel,
  onImport,
  onOpen,
}: {
  animals: VacImportAnimal[]
  insumos: Insumo[]
  vets?: VacImportVet[]
  onCancel: () => void
  onImport: (rows: VacunaImportRow[]) => Promise<CsvImportOutcome>
  onOpen?: () => void
}) {
  const vaccineNames = useMemo(() => vaccineSupplyNames(insumos), [insumos])
  const vetNames = useMemo(
    () => vets.map((v) => v.name).sort((a, b) => a.localeCompare(b, 'es')),
    [vets],
  )
  const specs = useMemo(() => vacImportSpecs(vaccineNames, vetNames), [vaccineNames, vetNames])
  const shared = useMemo(() => vacSharedColumns(), [])
  const required = VAC_REQUIRED_COLS
  return (
    <CsvImportModal
      title="Importar historiales sanitarios desde CSV o Excel"
      subtitle={`Columnas requeridas: ${required.join(', ')}; las demás dependen del tipo de evento (ver instrucciones). La vacuna debe existir en Insumos. No descuenta insumos: es historial, no un evento nuevo.`}
      shared={shared}
      headers={VAC_COLUMNS}
      specs={specs}
      errorsFilename="salud-animal-errores"
      parse={(text) => parseVacunasCsv(text, { animals, insumos, vets })}
      onImport={onImport}
      onCancel={onCancel}
      onOpen={onOpen}
      template={{
        filename: 'plantilla_historiales_sanitarios.csv',
        headers: VAC_COLUMNS,
        rows: templateRows(animals, vaccineNames),
      }}
    />
  )
}
