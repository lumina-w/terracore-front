import type { BackendAnimal, Animal } from './types'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { db } from '@/lib/db'

const BASE = '/api/v1/animals'

const TYPE_MAP: Record<BackendAnimal['type'], Animal['tipo']> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
}

const TYPE_MAP_INV: Record<Animal['tipo'], BackendAnimal['type']> = {
  Bovino: 'bovino',
  Porcino: 'porcino',
  Ovino: 'ovino',
  Caprino: 'caprino',
  Equino: 'equino',
  Avícola: 'avicola',
  Otro: 'otro',
}

const HEALTH_MAP: Record<BackendAnimal['health_status'], Animal['salud']> = {
  sano: 'Saludable',
  enfermo: 'Enfermo',
  en_tratamiento: 'En tratamiento',
  cuarentena: 'Cuarentena',
  fallecido: 'Fallecido',
}

const HEALTH_MAP_INV: Record<Animal['salud'], BackendAnimal['health_status']> = {
  Saludable: 'sano',
  Enfermo: 'enfermo',
  'En tratamiento': 'en_tratamiento',
  Cuarentena: 'cuarentena',
  Fallecido: 'fallecido',
}

export function fromBackend(b: BackendAnimal): Animal {
  return {
    _uuid: b.id,
    id: b.code,
    nombre: b.name,
    tipo: TYPE_MAP[(b.type ?? '').toLowerCase() as BackendAnimal['type']] ?? 'Otro',
    raza: b.breed,
    nacimiento: b.birth_date ?? '',
    peso: Number(b.weight_kg ?? 0),
    salud:
      HEALTH_MAP[(b.health_status ?? '').toLowerCase() as BackendAnimal['health_status']] ??
      'Saludable',
    ubicacion: b.location,
    purchase_price: b.purchase_price != null ? Number(b.purchase_price) : null,
    created_at: b.created_at ?? '',
    note: b.note ?? null,
    _dirty: (b as Record<string, unknown>)._dirty as boolean | undefined,
  }
}

export function toBackend(a: Partial<Animal>): Record<string, unknown> {
  return {
    code: a.id,
    name: a.nombre,
    type: a.tipo != null ? TYPE_MAP_INV[a.tipo] : undefined,
    breed: a.raza,
    birth_date: a.nacimiento || null,
    weight_kg: a.peso != null ? String(a.peso) : null,
    health_status: a.salud != null ? HEALTH_MAP_INV[a.salud] : undefined,
    location: a.ubicacion,
    purchase_price: a.purchase_price ?? null,
    note: a.note ?? '',
  }
}

export async function getAnimales(): Promise<{ animals: Animal[]; count: number }> {
  const firstRes = await fetchWithAuth(`${BASE}/`)
  if (!firstRes.ok) throw new Error(String(firstRes.status))
  const firstData = await firstRes.json()

  const total: number = firstData.count ?? 0
  const firstPage: BackendAnimal[] = firstData.results ?? []

  if (!firstData.next || firstPage.length >= total) {
    return { animals: firstPage.map(fromBackend), count: total }
  }

  const pageSize = firstPage.length
  const totalPages = Math.ceil(total / pageSize)

  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) =>
      fetchWithAuth(`${BASE}/?page=${i + 2}`)
        .then((r) => (r.ok ? r.json() : { results: [] as BackendAnimal[] }))
        .then((d: { results?: BackendAnimal[] }) => d.results ?? []),
    ),
  )

  const allRaw = [...firstPage, ...rest.flat()]
  return { animals: allRaw.map(fromBackend), count: total }
}

export async function createAnimal(a: Animal): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(a)),
  })
  if (!response.ok) await throwApiError(response)
  return fromBackend(await response.json())
}

export async function updateAnimal(a: Animal): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/${a._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(a)),
  })
  if (!response.ok) await throwApiError(response)
  return fromBackend(await response.json())
}

export async function deleteAnimal(uuid: string): Promise<void> {
  const response = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!response.ok) await throwApiError(response)
}

export type ImportValidationError = {
  row: number
  fields: Record<string, string[]>
}

export type ImportResult =
  | { status: 'OK'; created: number; errors: { row: number; detail: string }[]; total: number }
  | {
      status: 'VALIDATION_FAILED'
      error_count: number
      error_rows: number[]
      errors: ImportValidationError[]
      total_rows: number
    }

export async function bulkDeleteAnimals(uuids: string[]): Promise<void> {
  const response = await fetchWithAuth(`${BASE}/bulk-delete/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: uuids }),
  })
  if (!response.ok) await throwApiError(response)
}

export async function patchAnimalNote(uuid: string, note: string): Promise<Animal> {
  const response = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  if (!response.ok) await throwApiError(response)
  const serverRecord: BackendAnimal = await response.json()
  // The list reads from Dexie (useLiveQuery), not from this response: without
  // this write the saved note only shows up after the next /sync/ pull.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (db.animals as any).put({
    ...serverRecord,
    _dirty: false,
    _synced_at: new Date().toISOString(),
  })
  return fromBackend(serverRecord)
}

export async function importAnimales(records: Animal[]): Promise<ImportResult> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map((r) => toBackend(r)) }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 400 && data?.status === 'VALIDATION_FAILED') return data as ImportResult
  if (!res.ok) {
    const first = data && typeof data === 'object' ? Object.values(data)[0] : null
    throw new Error(Array.isArray(first) ? first[0] : String(first ?? res.status))
  }
  return { ...data, status: 'OK' }
}
