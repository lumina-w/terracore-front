import type { BackendVaccineRecord, VacunaRecord, AnimalSimple } from './types'
import { fetchWithAuth } from '@/services/auth'

const BASE_VAC = '/api/v1/health/vaccines'
const BASE_ANI = '/api/v1/animals'

const HEALTH_MAP: Record<string, string> = {
  sano:           'Saludable',
  enfermo:        'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena:     'Cuarentena',
  fallecido:      'Fallecido',
}

const TYPE_MAP: Record<string, string> = {
  bovino:   'Bovino',
  porcino:  'Porcino',
  ovino:    'Ovino',
  caprino:  'Caprino',
  equino:   'Equino',
  avicola:  'Avícola',
  otro:     'Otro',
}

export function animalFromBackend(b: Record<string, unknown>): AnimalSimple {
  return {
    _uuid:   String(b.id),
    id:      String(b.code ?? ''),
    nombre:  String(b.name ?? ''),
    especie: TYPE_MAP[String(b.type ?? '').toLowerCase()] ?? String(b.type ?? ''),
    raza:    String(b.breed ?? ''),
    estado:  HEALTH_MAP[String(b.health_status ?? '').toLowerCase()] ?? String(b.health_status ?? ''),
  }
}

const RESULT_MAP: Record<BackendVaccineRecord['result'], VacunaRecord['resultado']> = {
  exitoso:   'exitoso',
  reaccion:  'reacción',
  pendiente: 'pendiente',
}

const RESULT_MAP_INV: Record<VacunaRecord['resultado'], BackendVaccineRecord['result']> = {
  'exitoso':   'exitoso',
  'reacción':  'reaccion',
  'pendiente': 'pendiente',
}

export function fromBackend(b: BackendVaccineRecord): VacunaRecord {
  return {
    _uuid:          b.id,
    id:             b.code,
    animalId:       b.animal,
    vacuna:         b.vaccine_name,
    aplicada:       b.applied_at,
    dosis:          Number(b.dose ?? 0),
    unidad:         b.unit || 'ml',
    veterinario:    b.responsible,
    proxima:        b.expires_at,
    resultado:      RESULT_MAP[b.result.toLowerCase() as BackendVaccineRecord['result']],
    treatment_cost: b.treatment_cost != null ? Number(b.treatment_cost) : null,
    supply_used:    b.supply_used ?? null,
    quantity_used:  b.quantity_used != null ? Number(b.quantity_used) : null,
    is_expired:     b.is_expired,
    is_due_soon:    b.is_due_soon,
    can_edit:       b.can_edit ?? true,
  }
}

export function toBackend(v: Partial<VacunaRecord>): Record<string, unknown> {
  return {
    code:           v.id || undefined,
    animal:         v.animalId,
    vaccine_name:   v.vacuna,
    applied_at:     v.aplicada,
    expires_at:     v.proxima,
    responsible:    v.veterinario ?? '',
    result:         v.resultado != null ? RESULT_MAP_INV[v.resultado] : undefined,
    dose:           v.dosis          != null ? String(v.dosis)          : null,
    unit:           v.unidad         ?? '',
    treatment_cost: v.treatment_cost != null ? String(v.treatment_cost) : null,
    supply_used:    v.supply_used    ?? null,
    quantity_used:  v.quantity_used  != null ? String(v.quantity_used)  : null,
  }
}

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch { /* usar status */ }
  throw new Error(message)
}

export async function getAnimalesSalud(): Promise<AnimalSimple[]> {
  const res = await fetchWithAuth(`${BASE_ANI}/?page_size=10000`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: Record<string, unknown>[] = data.results ?? data
  return raw.map(animalFromBackend)
}

export async function getVacunas(): Promise<VacunaRecord[]> {
  const res = await fetchWithAuth(`${BASE_VAC}/?page_size=10000`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendVaccineRecord[] = data.results ?? data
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

export async function updateVacuna(v: VacunaRecord): Promise<VacunaRecord> {
  const res = await fetchWithAuth(`${BASE_VAC}/${v._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(v)),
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

const BASE_DOSIS = '/api/v1/salud-animal/dosis'

function fromBackendDosis(b: Record<string, unknown>): VacunaRecord {
  return {
    _uuid:          String(b.id ?? ''),
    id:             '',
    animalId:       String(b.animal ?? ''),
    vacuna:         String(b.vacuna_nombre ?? ''),
    aplicada:       '',
    dosis:          0,
    unidad:         'ml',
    veterinario:    '',
    proxima:        String(b.fecha_programada ?? ''),
    resultado:      'pendiente',
    treatment_cost: null,
    supply_used:    null,
    quantity_used:  null,
    is_expired:     false,
    is_due_soon:    false,
    can_edit:       false,
  }
}

export async function getDosisCalendario(
  fechaMin: string,
  fechaMax: string,
): Promise<VacunaRecord[]> {
  const params = new URLSearchParams({ fecha_desde: fechaMin, fecha_hasta: fechaMax })
  const res = await fetchWithAuth(`${BASE_DOSIS}/?${params}`)
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw = (data.results ?? data) as Record<string, unknown>[]
  return raw.map(fromBackendDosis)
}

export async function importVacunas(
  records: VacunaRecord[]
): Promise<{ created: number; errors: { row: number; detail: string }[]; total: number }> {
  const res = await fetchWithAuth(`${BASE_VAC}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(r => toBackend(r)) }),
  })
  if (!res.ok) await throwApiError(res)
  return res.json()
}
