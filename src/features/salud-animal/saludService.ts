import { db } from '@/lib/db'
import { toQtyString } from '@/lib/quantity'
import { isNextDoseDueWithin, isNextDoseExpired } from './doseStatus'
import { importWithFallback, offlineImportMessage, queueImportedRows } from '@/lib/offlineImport'
import type { BackendVaccineRecord, VacunaRecord, AnimalSimple, SupplyDecreased } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import type { Insumo } from '@/features/insumos/types'
import type { Usuario } from '@/features/usuarios/types'

const BASE_VAC = '/api/v1/health/vaccines'
const BASE_ANI = '/api/v1/animals'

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
    animalId: b.animal,
    vacuna: b.vaccine_name,
    aplicada: b.applied_at,
    dosis: Number(b.dose ?? 0),
    unidad: b.unit || 'ml',
    veterinario: b.responsible,
    proxima: b.expires_at,
    resultado: RESULT_MAP[b.result.toLowerCase() as BackendVaccineRecord['result']],
    treatment_cost: b.treatment_cost != null ? Number(b.treatment_cost) : null,
    supply_used: b.supply_used ?? null,
    quantity_used: b.quantity_used != null ? Number(b.quantity_used) : null,
    proximaAplicada: b.next_dose_applied === true,
    proximaHora: b.expires_time ? b.expires_time.slice(0, 5) : '',
    notas: b.notes ?? '',
    is_expired: isNextDoseExpired({ proxima: b.expires_at, proximaAplicada: b.next_dose_applied }),
    is_due_soon: isNextDoseDueWithin(
      { proxima: b.expires_at, proximaAplicada: b.next_dose_applied },
      30,
    ),
    _dirty: (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(v: Partial<VacunaRecord>): Record<string, unknown> {
  return {
    code: v.id || undefined,
    animal: v.animalId,
    vaccine_name: v.vacuna,
    applied_at: v.aplicada,
    expires_at: v.proxima,
    next_dose_applied: v.proximaAplicada ?? false,
    expires_time: v.proximaHora ? `${v.proximaHora}:00` : null,
    notes: (v.notas ?? '').trim(),
    responsible: v.veterinario ?? '',
    result: v.resultado != null ? RESULT_MAP_INV[v.resultado] : undefined,
    dose: v.dosis != null ? toQtyString(v.dosis) : null,
    unit: v.unidad ?? '',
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
 * The stock the client still discounts after registering a vaccination: the
 * `Vacuna` supply named like the vaccine, by the applied dose. `supply_used`
 * never appears here, because the POST already discounted it by
 * `quantity_used`.
 */
export function vaccineDoseDiscount(
  v: Pick<VacunaRecord, 'vacuna' | 'dosis'>,
  insumos: Insumo[],
): { uuid: string; cantidad: number } | null {
  const vacInsumo = insumos.find((i) => i.categoria === 'Vacuna' && i.nombre === v.vacuna)
  if (!vacInsumo || !(v.dosis > 0)) return null
  return { uuid: vacInsumo._uuid, cantidad: v.dosis }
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
  vaccine_name: string
  applied_at: string
  expires_at: string
  next_dose_applied?: boolean
  dose?: string
  unit?: string
  result?: string
  treatment_cost?: string
  notes?: string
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
    const { animal_code: _code, ...rest } = r
    payloads.push({ ...rest, animal })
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
 * Columns of the exported CSV, in the same order the Historial table shows
 * them. `Animal` carries the animal's code (not its UUID), the same value
 * `health/vaccines/import/` reads back for its own `Animal` column, so an
 * exported file stays re-importable; `Nombre_animal` is added only for
 * legibility and is ignored on import.
 */
export const VAC_EXPORT_HEADERS = [
  'Animal',
  'Nombre_animal',
  'Vacuna',
  'Fecha_aplicacion',
  'Fecha_vencimiento',
  'Proxima_aplicada',
  'Dosis',
  'Unidad',
  'Resultado',
  'Veterinario',
]

function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/**
 * `iso` may carry a time and the backend's UTC offset (`aplicada`, from
 * `applied_at`); only the calendar date it names travels into the CSV, the
 * plain `YYYY-MM-DD` shape `health/vaccines/import/` accepts for
 * `Fecha_aplicacion`/`Fecha_vencimiento`.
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
): string {
  const animalMap = new Map(animals.map((a) => [a._uuid, a]))
  const vetMap = new Map(vets.map((v) => [v._uuid, v.nombre]))
  const head = VAC_EXPORT_HEADERS.join(',')
  const body = rows
    .map((r) => {
      const a = animalMap.get(r.animalId)
      return [
        a?.id ?? r.animalId,
        a?.nombre ?? '',
        r.vacuna,
        dateOnly(r.aplicada),
        dateOnly(r.proxima),
        r.proximaAplicada ? 'Sí' : 'No',
        r.dosis,
        r.unidad,
        r.resultado,
        r.veterinario ? (vetMap.get(r.veterinario) ?? r.veterinario) : '',
      ]
        .map(csvEscape)
        .join(',')
    })
    .join('\n')
  return head + '\n' + body
}
