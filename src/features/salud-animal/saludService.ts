import { commaDecimal } from '@/components/shared/importCommon'
import { db } from '@/lib/db'
import { VAC_COLUMNS } from '@/features/salud-animal/importSpecs'
import { toQtyString } from '@/lib/quantity'
import { doseToStock } from '@/lib/doseToStock'
import { isNextDoseDueWithin, isNextDoseExpired } from '@/features/salud-animal/doseStatus'
import { importWithFallback, offlineImportMessage, queueImportedRows } from '@/lib/offlineImport'
import type {
  BackendVaccineRecord,
  VacunaRecord,
  AnimalSimple,
  SupplyDecreased,
} from '@/features/salud-animal/types'
import type { Insumo } from '@/features/insumos/types'
import { TIPO_EVENTO_LABEL } from '@/features/salud-animal/types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import type { Usuario } from '@/features/usuarios/types'

const BASE_VAC = '/api/v1/health/vaccines'
const BASE_ANI = '/api/v1/animals'

export const NEXT_DOSE_BEFORE_APPLIED_MSG =
  'La fecha de la próxima dosis no puede ser anterior a la fecha de aplicación.'

export function isNextDoseBeforeApplied(appliedAt: string, nextDoseAt: string): boolean {
  const applied = /^\d{4}-\d{2}-\d{2}/.exec(appliedAt)?.[0]
  const nextDose = /^\d{4}-\d{2}-\d{2}/.exec(nextDoseAt)?.[0]
  if (!applied || !nextDose) return false
  const validDate = (value: string) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }
  return validDate(applied) && validDate(nextDose) && nextDose < applied
}

const STATUS_LABEL: Record<string, string> = {
  sano: 'Saludable',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
}

const HEALTH_MAP: Record<string, string> = {
  sano: 'Saludable',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
  fallecido: 'Fallecido',
}

const TYPE_MAP: Record<string, string> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
}

export function animalFromBackend(b: Record<string, unknown>): AnimalSimple {
  return {
    _uuid: String(b.id),
    id: String(b.code ?? ''),
    nombre: String(b.name ?? ''),
    especie: TYPE_MAP[String(b.type ?? '').toLowerCase()] ?? String(b.type ?? ''),
    raza: String(b.breed ?? ''),
    estado:
      HEALTH_MAP[String(b.health_status ?? '').toLowerCase()] ?? String(b.health_status ?? ''),
  }
}

const RESULT_MAP: Record<BackendVaccineRecord['result'], VacunaRecord['resultado']> = {
  exitoso: 'exitoso',
  reaccion: 'reacción',
  pendiente: 'pendiente',
}

const RESULT_MAP_INV: Record<VacunaRecord['resultado'], BackendVaccineRecord['result']> = {
  exitoso: 'exitoso',
  reacción: 'reaccion',
  pendiente: 'pendiente',
}

export function fromBackend(b: BackendVaccineRecord): VacunaRecord {
  return {
    _uuid: b.id,
    id: b.code,
    tipo: b.event_type ?? 'vacunacion',
    animalId: b.animal,
    vacuna: b.vaccine_name ?? '',
    aplicada: b.applied_at,
    dosis: Number(b.dose ?? 0),
    unidad: b.unit || 'ml',
    veterinario: b.responsible ?? '',
    horas: b.hours_worked != null ? Number(b.hours_worked) : null,
    proxima: b.expires_at ?? '',
    sede: b.facility ?? null,
    ubicacion: b.location ?? '',
    aplicadaPor: b.applied_by ?? null,
    lote: b.batch_lot ?? '',
    proximaAplicadaEn: b.next_dose_applied_at ?? null,
    proximaRegistro: b.next_dose_record ?? null,
    dose_supply: b.dose_supply ?? null,
    dose_quantity: b.dose_quantity != null ? Number(b.dose_quantity) : null,
    dose_supply_unit: b.dose_supply_unit ?? '',
    dose_quantity_used: b.dose_quantity_used != null ? Number(b.dose_quantity_used) : null,
    dose_unit_cost: b.dose_unit_cost != null ? Number(b.dose_unit_cost) : null,
    dose_movement: b.dose_movement ?? null,
    product_cost: b.product_cost != null ? Number(b.product_cost) : null,
    total_cost: b.total_cost != null ? Number(b.total_cost) : null,
    hallazgos: b.findings ?? '',
    estadoAnterior: b.health_status_before ?? '',
    estadoNuevo: b.health_status_after ?? '',
    resultado:
      RESULT_MAP[(b.result || 'pendiente').toLowerCase() as BackendVaccineRecord['result']],
    treatment_cost: b.treatment_cost != null ? Number(b.treatment_cost) : null,
    supply_used: b.supply_used ?? null,
    quantity_used: b.quantity_used != null ? Number(b.quantity_used) : null,
    proximaAplicada: b.next_dose_applied === true,
    proximaHora: b.expires_time ? b.expires_time.slice(0, 5) : '',
    notas: b.notes ?? '',
    createdAt: b.created_at ?? '',
    is_expired: isNextDoseExpired({
      proxima: b.expires_at ?? '',
      proximaAplicada: b.next_dose_applied,
    }),
    is_due_soon: isNextDoseDueWithin(
      { proxima: b.expires_at ?? '', proximaAplicada: b.next_dose_applied },
      30,
    ),
    _dirty: (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(v: Partial<VacunaRecord>): Record<string, unknown> {
  const tipo = v.tipo ?? 'vacunacion'
  const withProduct = tipo === 'vacunacion' || tipo === 'tratamiento'
  return {
    code: v.id || undefined,
    event_type: tipo,
    animal: v.animalId,
    vaccine_name: withProduct ? v.vacuna : '',
    applied_at: v.aplicada,
    expires_at: v.proxima || null,
    // Facility and location are left to the backend: it takes them from the
    // animal's location history on `applied_at`.
    applied_by: v.aplicadaPor || null,
    batch_lot: (v.lote ?? '').trim(),
    findings: tipo === 'revision' ? (v.hallazgos ?? '').trim() : '',
    ...(tipo === 'cambio_estado' && { health_status_after: v.estadoNuevo }),
    dose_supply: withProduct ? (v.dose_supply ?? null) : null,
    next_dose_applied: v.proximaAplicada ?? false,
    expires_time: v.proximaHora ? `${v.proximaHora}:00` : null,
    notes: (v.notas ?? '').trim(),
    responsible: v.veterinario ?? '',
    hours_worked: v.horas != null ? String(v.horas) : null,
    result: withProduct && v.resultado != null ? RESULT_MAP_INV[v.resultado] : undefined,
    dose: withProduct && v.dosis != null ? toQtyString(v.dosis) : null,
    unit: withProduct ? (v.unidad ?? '') : '',
    treatment_cost: v.treatment_cost != null ? String(v.treatment_cost) : null,
    supply_used: v.supply_used ?? null,
    quantity_used: v.quantity_used != null ? String(v.quantity_used) : null,
  }
}

/**
 * Payload of an edit. `supply_used` and `quantity_used` are fixed when the
 * record is created, which is when the backend discounts the stock, so they
 * are left out: the API ignores them on PUT/PATCH, and the version before that
 * rejected an edit that resent `supply_used` without the quantity it never
 * returned. Leaving them out works against both.
 */
export function toBackendUpdate(v: Partial<VacunaRecord>, isAdmin: boolean) {
  const payload = toBackend(v)
  delete payload.supply_used
  delete payload.quantity_used
  delete payload.dose_supply
  delete payload.event_type
  delete payload.health_status_after
  if (!isAdmin) delete payload.responsible
  return payload
}

/** The `supply_decreased` block of a create response, or null when there is none. */
export function supplyDecreasedOf(data: unknown): SupplyDecreased | null {
  if (typeof data !== 'object' || data === null) return null
  const block = (data as { supply_decreased?: unknown }).supply_decreased
  if (typeof block !== 'object' || block === null) return null
  const sd = block as Partial<SupplyDecreased>
  if (typeof sd.supply_name !== 'string' || typeof sd.quantity_decreased !== 'number') return null
  return {
    supply_id: String(sd.supply_id ?? ''),
    supply_name: sd.supply_name,
    quantity_decreased: sd.quantity_decreased,
    remaining: Number(sd.remaining ?? 0),
  }
}

/**
 * What saving the event will discount from its product supply (`dose_supply`):
 * the dose converted to the stock's unit, the same rule the backend applies
 * (`doseToStock`). `null` without a product supply or a dose; `cantidad: null`
 * when the dose's unit cannot be converted (the backend refuses the record).
 * The client never discounts it itself: the POST, or the /sync/ push, does.
 */
export function doseStockDiscount(
  v: Pick<VacunaRecord, 'dose_supply' | 'dosis' | 'unidad'>,
  insumos: Insumo[],
): { uuid: string; nombre: string; cantidad: number | null; unidad: string } | null {
  if (!v.dose_supply || !(v.dosis > 0)) return null
  const supply = insumos.find((i) => i._uuid === v.dose_supply)
  if (!supply) return null
  return {
    uuid: supply._uuid,
    nombre: supply.nombre,
    cantidad: doseToStock(supply, v.dosis, v.unidad),
    unidad: supply.unidad,
  }
}

export async function getAnimalesSalud(): Promise<AnimalSimple[]> {
  const raw = await fetchAllPages<Record<string, unknown>>(`${BASE_ANI}/`)
  return raw.map(animalFromBackend)
}

export async function getVacunas(): Promise<VacunaRecord[]> {
  const raw = await fetchAllPages<BackendVaccineRecord>(`${BASE_VAC}/`)
  return raw.map(fromBackend)
}

export async function createVacuna(v: VacunaRecord): Promise<VacunaRecord> {
  const res = await fetchWithAuth(`${BASE_VAC}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(v)),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateVacuna(v: VacunaRecord, isAdmin = true): Promise<VacunaRecord> {
  const payload = toBackendUpdate(v, isAdmin)
  const res = await fetchWithAuth(`${BASE_VAC}/${v._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteVacuna(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE_VAC}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

/**
 * One row of a bulk CSV import. `animal_code` (not the animal's UUID) is what
 * a hand-filled CSV can have: `health/vaccines/import/` resolves it to the
 * animal server-side, the same way `animals/import/` resolves `code`.
 * `supply_used`/`quantity_used` are deliberately not part of this shape: the
 * backend rejects them on import (a historial import cannot move today's
 * stock for something that already happened).
 */
export type VacunaImportRow = {
  animal_code: string
  event_type?: 'vacunacion' | 'tratamiento' | 'revision' | 'cambio_estado'
  vaccine_name: string
  applied_at: string
  expires_at: string | null
  /** Facility by name; empty = from the animal's location history. */
  facility_name?: string
  location?: string
  batch_lot?: string
  findings?: string
  health_status_after?: string
  next_dose_applied?: boolean
  dose?: string
  unit?: string
  result?: string
  treatment_cost?: string
  notes?: string
  /** User id of the responsible veterinarian, resolved from the name in the file. */
  responsible?: string
  hours_worked?: string
}

export type ImportRowError = { row: number; fields: Record<string, string[]> }

/**
 * `health/vaccines/import/` is all-or-nothing: either every row is valid and
 * all get created (`SUCCESS`), or none do and every row's errors come back
 * together (`VALIDATION_FAILED`). There is no partial-success shape here,
 * unlike some other imports.
 */
export type ImportResult =
  | {
      status: 'SUCCESS'
      created: number
      message: string
      /** The backend already wrote the activity entry of this import. */
      activity_logged?: boolean
    }
  | {
      status: 'VALIDATION_FAILED'
      total_rows: number
      error_count: number
      error_rows: number[]
      errors: ImportRowError[]
      message: string
    }

export async function importVacunas(records: VacunaImportRow[]): Promise<ImportResult> {
  return importWithFallback(
    () => importVacunasOnline(records),
    () => importVacunasOffline(records),
  )
}

/**
 * Offline the animal of each row (a code in the CSV) is resolved in Dexie and
 * every row is saved like a manual record; a code that is not on this device
 * comes back as a row error, the same shape the server uses.
 */
async function importVacunasOffline(records: VacunaImportRow[]): Promise<ImportResult> {
  const animals = (await db.animals.toArray()) as unknown as { id: string; code: string }[]
  const byCode = new Map(animals.map((a) => [String(a.code).toLowerCase(), a.id]))
  const facilities = (await db.facilities.toArray()) as unknown as {
    id: string
    name: string
    deleted_at?: string | null
  }[]
  const facilityByName = new Map(
    facilities.filter((f) => !f.deleted_at).map((f) => [f.name.trim().toLowerCase(), f.id]),
  )
  const errors: ImportRowError[] = []
  const payloads: Record<string, unknown>[] = []
  records.forEach((r, i) => {
    const animal = byCode.get(
      String(r.animal_code ?? '')
        .trim()
        .toLowerCase(),
    )
    if (!animal) {
      errors.push({ row: i + 1, fields: { animal_code: ['No existe un animal con este código.'] } })
      return
    }
    const { animal_code: _code, facility_name, ...rest } = r
    // /sync/ takes the facility by id; empty lets the server read the history.
    const facility = facility_name
      ? facilityByName.get(facility_name.trim().toLowerCase())
      : undefined
    if (facility_name && !facility) {
      errors.push({ row: i + 1, fields: { facility: ['No existe una sede con este nombre.'] } })
      return
    }
    payloads.push({ ...rest, animal, skip_dose_discount: true, ...(facility && { facility }) })
  })
  if (errors.length > 0) {
    return {
      status: 'VALIDATION_FAILED',
      total_rows: records.length,
      error_count: errors.length,
      error_rows: errors.map((e) => e.row),
      errors,
      message: 'Hay filas con errores. No se importó ninguna.',
    }
  }
  await queueImportedRows('vaccine_records', payloads)
  return {
    status: 'SUCCESS',
    created: payloads.length,
    message: offlineImportMessage(payloads.length, 'registro', 'registros'),
    activity_logged: true,
  }
}

async function importVacunasOnline(records: VacunaImportRow[]): Promise<ImportResult> {
  const res = await fetchWithAuth(`${BASE_VAC}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 400 && data?.status === 'VALIDATION_FAILED') return data as ImportResult
  if (!res.ok) {
    const first = data && typeof data === 'object' ? Object.values(data)[0] : null
    throw new Error(Array.isArray(first) ? first[0] : String(first ?? res.status))
  }
  return data as ImportResult
}

/**
 * Columns of the exported CSV: the import template (`VAC_COLUMNS`) in its order, so an
 * exported file imports back as it is, then the animal's name, only for reading, which
 * the import ignores.
 */
export const VAC_EXPORT_HEADERS = [...VAC_COLUMNS, 'Nombre animal']

function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * `iso` may carry a time and the backend's UTC offset (`aplicada`, from
 * `applied_at`); only the calendar date it names travels into the CSV, the
 * plain `YYYY-MM-DD` shape the import reads for Aplicada and Próxima dosis.
 */
function dateOnly(iso: string): string {
  return iso ? iso.split('T')[0] : ''
}

/**
 * The rows the Historial tab shows, turned into the exported CSV. `animals`
 * and `vets` resolve `animalId`/`veterinario` (UUIDs) into the code/name the
 * screen already shows, instead of the raw id; an id with no match falls back
 * to itself, the same way `produccionCsv.rowsToCSV` treats an unknown
 * `Responsable`.
 */
export function vacunasToCSV(
  rows: VacunaRecord[],
  animals: AnimalSimple[],
  vets: Usuario[],
  facilities: Map<string, string> = new Map(),
): string {
  const animalMap = new Map(animals.map((a) => [a._uuid, a]))
  const vetMap = new Map(vets.map((v) => [v._uuid, v.nombre]))
  const head = VAC_EXPORT_HEADERS.join(',')
  const body = rows
    .map((r) => {
      const a = animalMap.get(r.animalId)
      const tipo = r.tipo ?? 'vacunacion'
      const withProduct = tipo === 'vacunacion' || tipo === 'tratamiento'
      const values: Record<string, unknown> = {
        'Animal (nombre e identificador)': a?.id ?? r.animalId,
        'Tipo de evento': TIPO_EVENTO_LABEL[tipo],
        'Vacuna o medicamento': r.vacuna,
        'Fecha de aplicación': dateOnly(r.aplicada),
        Sede: r.sede ? (facilities.get(r.sede) ?? '') : '',
        Ubicación: r.ubicacion ?? '',
        'Fecha de la próxima dosis': dateOnly(r.proxima),
        'Dosis aplicada': withProduct ? commaDecimal(r.dosis) : '',
        Unidad: withProduct ? r.unidad : '',
        'Resultado del tratamiento': withProduct && r.resultado !== 'pendiente' ? r.resultado : '',
        'Próxima dosis aplicada': r.proximaAplicada ? 'Sí' : 'No',
        Veterinario: r.veterinario ? (vetMap.get(r.veterinario) ?? r.veterinario) : '',
        Costo: commaDecimal(r.treatment_cost ?? 0),
        'Fecha de creación': dateOnly(r.createdAt ?? ''),
        Código: r.id,
        'Hora de la próxima dosis': r.proximaHora ?? '',
        'Horas de trabajo': r.horas ?? '',
        'Aplicada por': r.aplicadaPor ?? '',
        'Insumo usado': r.supply_used ?? '',
        'Cantidad descontada': r.quantity_used ?? '',
        'Insumo de dosis': r.dose_supply ?? '',
        'Costo total': r.total_cost ?? '',
        'Fecha próxima aplicada': dateOnly(r.proximaAplicadaEn ?? ''),
        'Registro próxima dosis': r.proximaRegistro ?? '',
        'Cantidad usada dosis': r.dose_quantity_used ?? '',
        'Cantidad dosis': r.dose_quantity ?? '',
        'Unidad insumo dosis': r.dose_supply_unit ?? '',
        'Costo por unidad de la dosis': r.dose_unit_cost ?? '',
        'Movimiento dosis': r.dose_movement ?? '',
        'Costo producto': r.product_cost ?? '',
        'Estado anterior': r.estadoAnterior ?? '',
        'Próxima vencida': r.is_expired ? 'Sí' : 'No',
        'Próxima por vencer': r.is_due_soon ? 'Sí' : 'No',
        'Lote del medicamento': r.lote ?? '',
        Hallazgos: r.hallazgos ?? '',
        'Estado nuevo':
          tipo === 'cambio_estado'
            ? (STATUS_LABEL[r.estadoNuevo ?? ''] ?? r.estadoNuevo ?? '')
            : '',
        'Notas del evento': r.notas ?? '',
        'Nombre animal': a?.nombre ?? '',
      }
      return VAC_EXPORT_HEADERS.map((header) => csvEscape(values[header])).join(',')
    })
    .join('\n')
  return head + '\n' + body
}
