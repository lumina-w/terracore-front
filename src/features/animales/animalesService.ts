import { assertRowsHaveFacility } from '@/lib/facilityGuard'
import {
  importWithFallback,
  isOffline,
  offlineImportMessage,
  queueImportedRows,
} from '@/lib/offlineImport'
import { offlineMutation } from '@/lib/offlineMutation'
import type { BackendAnimal, Animal, ExitReason } from '@/features/animales/types'
import { parseDecimalInput } from '@/features/produccion/numbers'
import { fetchWithAuth } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { db } from '@/lib/db'

const BASE = '/api/v1/animals'

export const TYPE_MAP: Record<BackendAnimal['type'], Animal['tipo']> = {
  bovino: 'Bovino',
  porcino: 'Porcino',
  ovino: 'Ovino',
  caprino: 'Caprino',
  equino: 'Equino',
  avicola: 'Avícola',
  otro: 'Otro',
}

export const TYPE_MAP_INV: Record<Animal['tipo'], BackendAnimal['type']> = {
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
    sexo: b.sex === 'macho' ? 'Macho' : b.sex === 'hembra' ? 'Hembra' : '',
    especie: b.species ?? '',
    finalidades: b.purposes ?? [],
    madre: b.mother ?? null,
    nacimiento: b.birth_date ?? '',
    edad: b.age ?? '',
    peso: Number(b.weight_kg ?? 0),
    salud:
      HEALTH_MAP[(b.health_status ?? '').toLowerCase() as BackendAnimal['health_status']] ??
      'Saludable',
    ubicacion: b.location,
    facility: b.facility ?? null,
    purchase_price: b.purchase_price != null ? Number(b.purchase_price) : null,
    acquired_at: b.acquired_at ?? null,
    exit_reason: b.exit_reason ?? null,
    sale_value: b.sale_value != null ? Number(b.sale_value) : null,
    exited_at: b.exited_at ?? null,
    exit_note: b.exit_note ?? '',
    health_before_exit: b.health_before_exit
      ? (HEALTH_MAP[(b.health_before_exit ?? '').toLowerCase() as BackendAnimal['health_status']] ??
        b.health_before_exit)
      : '',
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
    // Left out when empty: the backend refuses to clear a sex an animal already has.
    sex: a.sexo ? (a.sexo === 'Macho' ? 'macho' : 'hembra') : undefined,
    species: a.especie,
    purposes: a.finalidades,
    mother: a.madre === undefined ? undefined : a.madre,
    birth_date: a.nacimiento || null,
    weight_kg: a.peso != null ? String(a.peso) : null,
    health_status: a.salud != null ? HEALTH_MAP_INV[a.salud] : undefined,
    location: a.ubicacion,
    // Only forward `facility` when the caller set it: `undefined` here means
    // "don't touch it", not "unassign it" (useAnimales.create stamps the
    // active facility itself; import.ts:animales-page.tsx does the same for
    // rows the CSV left blank).
    facility: a.facility !== undefined ? a.facility : undefined,
    purchase_price: a.purchase_price ?? null,
    // An empty date is left out, never sent as null/'': the backend refuses to clear
    // a field that has a value, and a create without it is blocked by the form.
    acquired_at: a.acquired_at ? a.acquired_at : undefined,
    ...(a.exit_reason !== undefined
      ? {
          exit_reason: a.exit_reason,
          exited_at: a.exited_at ?? null,
          sale_value: a.sale_value ?? null,
          exit_note: a.exit_note ?? '',
          health_before_exit: a.health_before_exit
            ? (HEALTH_MAP_INV[a.health_before_exit as Animal['salud']] ?? a.health_before_exit)
            : '',
        }
      : {}),
    note: a.note ?? '',
  }
}

export interface ExitInput {
  reason: ExitReason
  /** Only a sale can have a value; anything else is sent as 0. */
  saleValue: number
  exitedAt: string
  /** Notes on the exit, any reason; required with "otro". */
  note?: string
}

/**
 * The three exit fields travel together (PATCH /animals/{id}/ or the outbox
 * update). A death also marks the animal fallecido, so the list reflects it at
 * once and offline.
 */
export function exitPayload(e: ExitInput, currentHealth?: string): Record<string, unknown> {
  // A death keeps the health it had, so reverting it gives that back (the
  // server keeps its own copy; this one is for the row on this device).
  const before =
    e.reason === 'muerte' && currentHealth && currentHealth !== 'fallecido'
      ? { health_before_exit: currentHealth }
      : {}
  return {
    ...before,
    exit_reason: e.reason,
    sale_value: e.reason === 'venta' ? e.saleValue : 0,
    exited_at: e.exitedAt,
    exit_note: (e.note ?? '').trim(),
    ...(e.reason === 'muerte' ? { health_status: 'fallecido' } : {}),
  }
}

/**
 * `exit_reason: null` reverts the exit and clears its fields; a death also gets
 * back the health the animal had before it.
 */
export function revertExitPayload(row?: Record<string, unknown>): Record<string, unknown> {
  const before = row?.health_status === 'fallecido' ? row?.health_before_exit : undefined
  return {
    exit_reason: null,
    sale_value: null,
    exited_at: null,
    exit_note: '',
    health_before_exit: '',
    ...(typeof before === 'string' && before ? { health_status: before } : {}),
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
  | {
      status: 'OK' | 'SUCCESS'
      created: number
      message: string
      /** The backend already wrote the activity entry of this import. */
      activity_logged?: boolean
    }
  | {
      status: 'VALIDATION_FAILED'
      error_count: number
      error_rows: number[]
      errors: ImportValidationError[]
      total_rows: number
      message: string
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
  // Online the server answers and Dexie takes its copy; offline (or if the
  // connection drops) the note is saved on this device and queued for `/sync/`.
  await offlineMutation({
    model: 'animals',
    operation: 'update',
    record_id: uuid,
    payload: { note, id: uuid },
    apiCall: () =>
      fetchWithAuth(`${BASE}/${uuid}/`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note }),
      }),
    isOnline: !isOffline(),
  })
  // The list reads from Dexie (useLiveQuery), not from the response.
  const row = await db.animals.get(uuid)
  return fromBackend(row as unknown as BackendAnimal)
}

/**
 * Parses the CSV "Precio_adq" column. `null` means "no valid price" (empty
 * cell, or text that isn't a number), which the caller reports as required.
 * A literal 0 is a valid price and must stay 0, not fall back to null: `||`
 * would turn it into null because `0` is falsy.
 *
 * Read with `parseDecimalInput`, like the weight and like the money columns of
 * the other imports: stripping every character that is not a digit or a point
 * turned `2500000,50` into 250000050.
 */
export function parsePrecioAdqCSV(raw: string): number | null {
  return parseDecimalInput(raw)
}

/**
 * Parses the "Peso" column of the import (kg, two decimals on the server and in
 * the form). `null` is a cell that is empty or cannot be read as one number,
 * which the caller reports as a row error. It used to strip every character
 * that is not a digit or a point, so `445,5` was imported as 4455.
 *
 * `parseDecimalInput` is the two-decimal sibling of `parseQuantityText`, the one
 * the Herramientas, Producción and Cultivos imports already read their figures
 * with: `445,5` and `445.5` work, and `1.500` or `1,500` are refused, since
 * three digits after one separator are thousands to one reader and decimals to
 * another.
 */
export function parsePesoCSV(raw: string): number | null {
  return parseDecimalInput(raw)
}

/**
 * Resolves an optional "Sede" CSV cell to a facility id by exact name match,
 * ignoring case, accents and repeated spaces. Returns null for a blank cell (the caller
 * falls back to the active facility) or a name that matches nothing.
 */
export function resolveFacilityIdCSV(
  raw: string,
  facilities: { id: string; name: string }[],
): string | null {
  const name = facilityKey(raw)
  if (!name) return null
  const match = facilities.find((f) => facilityKey(f.name) === name)
  return match?.id ?? null
}

/** A facility name as the CSV match reads it: no case, accents or extra spaces. */
function facilityKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export async function importAnimales(records: Animal[]): Promise<ImportResult> {
  // A facility is mandatory: refused before any request or outbox entry.
  assertRowsHaveFacility(records)
  return importWithFallback(
    () => importAnimalesOnline(records),
    async () => {
      // Offline the rows were already validated by the CSV parser of the page;
      // they are saved like manual creations and `/sync/` checks them again.
      // A mother on an earlier row has no server id yet: give each row its id here
      // so the calf points at the one its mother is queued with.
      const ids = new Map<string, string>()
      const payloads = records.map((r) => {
        const id = crypto.randomUUID()
        if (r.id) ids.set(r.id.toLowerCase(), id)
        const mother = r.madreCode ? ids.get(r.madreCode.toLowerCase()) : undefined
        return { ...toBackend(r), id, ...(mother ? { mother } : {}) }
      })
      await queueImportedRows('animals', payloads)
      return {
        status: 'OK' as const,
        created: records.length,
        message: offlineImportMessage(records.length, 'animal', 'animales'),
        activity_logged: true,
      }
    },
  )
}

async function importAnimalesOnline(records: Animal[]): Promise<ImportResult> {
  const res = await fetchWithAuth(`${BASE}/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      records: records.map((r) => ({
        ...toBackend(r),
        // The server links it once it creates the mother's row.
        ...(r.madreCode ? { mother_code: r.madreCode } : {}),
      })),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 400 && data?.status === 'VALIDATION_FAILED') return data as ImportResult
  if (!res.ok) {
    const first = data && typeof data === 'object' ? Object.values(data)[0] : null
    throw new Error(Array.isArray(first) ? first[0] : String(first ?? res.status))
  }
  return { ...data, status: 'OK' }
}
