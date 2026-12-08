import { useMemo, useState, useCallback, useRef } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Animal, BackendAnimal } from '@/features/animales/types'
import {
  exitPayload,
  fromBackend,
  revertExitPayload,
  toBackend,
  type ExitInput,
} from '@/features/animales/animalesService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { todayInBogota } from '@/lib/dates'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useWriteFacility } from '@/hooks/useWriteFacility'

export type BulkDeleteResult = { deleted_count: number; message: string }

// Fields a numeric `ordering` value can sort by: everything else compares as
// text. Matches the shape stored in Dexie (BackendAnimal), not the mapped
// display fields the table shows.
const NUMERIC_ORDER_FIELDS = new Set(['weight_kg', 'purchase_price', 'sale_value'])

/**
 * Same semantics as `back/animals/services.py::get_filtered_animals`, applied
 * to the local Dexie rows instead of a queryset: multi-value filters are OR'd
 * within the field, ranges are inclusive, and `search` matches across
 * name/code/breed/location (split on whitespace so the header search box and
 * the per-column code/name filters, which `buildQueryString` joins into one
 * string, all still match independently).
 */
export function applyAnimalFilters(
  rows: BackendAnimal[],
  params: URLSearchParams,
): BackendAnimal[] {
  let filtered = rows

  const searchRaw = params.get('search')?.trim()
  if (searchRaw) {
    const terms = searchRaw.toLowerCase().split(/\s+/).filter(Boolean)
    filtered = filtered.filter((a) => {
      const haystacks = [a.name, a.code, a.breed, a.location].map((v) =>
        String(v ?? '').toLowerCase(),
      )
      return terms.every((term) => haystacks.some((h) => h.includes(term)))
    })
  }

  const types = params.getAll('type')
  if (types.length > 0) {
    filtered = filtered.filter((a) => types.includes(String(a.type ?? '')))
  }

  const statuses = params.getAll('health_status')
  if (statuses.length > 0) {
    filtered = filtered.filter((a) => statuses.includes(String(a.health_status ?? '')))
  }

  const healthBefore = params.getAll('health_before_exit')
  if (healthBefore.length > 0) {
    filtered = filtered.filter((a) => healthBefore.includes(String(a.health_before_exit ?? '')))
  }

  const locations = params.getAll('location')
  if (locations.length > 0) {
    filtered = filtered.filter((a) =>
      locations.some((loc) =>
        String(a.location ?? '')
          .toLowerCase()
          .includes(loc.toLowerCase()),
      ),
    )
  }

  // The Sede column filter (facility ids). Not `facility`: that one is the
  // single sede picked in the header.
  const sedes = params.getAll('facility_in')
  if (sedes.length > 0) {
    filtered = filtered.filter((a) => sedes.includes(String(a.facility ?? '')))
  }

  const breeds = params.getAll('breed')
  if (breeds.length > 0) {
    filtered = filtered.filter((a) =>
      breeds.some((b) =>
        String(a.breed ?? '')
          .toLowerCase()
          .includes(b.toLowerCase()),
      ),
    )
  }

  const species = params.getAll('species').map((x) => x.toLowerCase())
  if (species.length > 0)
    filtered = filtered.filter((a) => species.includes(String(a.species ?? '').toLowerCase()))

  const purposes = params.getAll('purpose')
  if (purposes.length > 0)
    filtered = filtered.filter((a) => (a.purposes ?? []).some((x) => purposes.includes(x)))

  const mothers = params
    .getAll('mother')
    .map((m) => m.trim().toLowerCase())
    .filter(Boolean)
  if (mothers.length > 0) {
    const byId = new Map(rows.map((a) => [a.id, a]))
    filtered = filtered.filter((a) => {
      const m = a.mother ? byId.get(a.mother) : undefined
      if (!m) return false
      const label = `${m.code} ${m.name}`.toLowerCase()
      return mothers.some((q) => label.includes(q))
    })
  }

  const sexes = params.getAll('sex')
  if (sexes.length > 0) filtered = filtered.filter((a) => sexes.includes(String(a.sex ?? '')))

  const weightMin = params.get('weight_min')
  if (weightMin) filtered = filtered.filter((a) => Number(a.weight_kg ?? 0) >= Number(weightMin))
  const weightMax = params.get('weight_max')
  if (weightMax) filtered = filtered.filter((a) => Number(a.weight_kg ?? 0) <= Number(weightMax))

  // `buildQueryString` (animales-page.tsx) uses `purchase_price_min/max`;
  // `price_min/max` (the backend's own names) are accepted too, for a caller
  // that queries this hook the way it would query the REST endpoint.
  const priceMin = params.get('purchase_price_min') ?? params.get('price_min')
  if (priceMin) filtered = filtered.filter((a) => Number(a.purchase_price ?? 0) >= Number(priceMin))
  const priceMax = params.get('purchase_price_max') ?? params.get('price_max')
  if (priceMax) filtered = filtered.filter((a) => Number(a.purchase_price ?? 0) <= Number(priceMax))

  const birthMin = params.get('birth_date_min')
  if (birthMin) filtered = filtered.filter((a) => (a.birth_date ?? '') >= birthMin)
  const birthMax = params.get('birth_date_max')
  if (birthMax) filtered = filtered.filter((a) => (a.birth_date ?? '') <= birthMax)

  const between = (min: string, max: string, of: (a: BackendAnimal) => string) => {
    const lo = params.get(min)
    if (lo) filtered = filtered.filter((a) => of(a) !== '' && of(a) >= lo)
    const hi = params.get(max)
    if (hi) filtered = filtered.filter((a) => of(a) !== '' && of(a) <= hi)
  }
  between('acquired_at_min', 'acquired_at_max', (a) => String(a.acquired_at ?? ''))
  between('exited_at_min', 'exited_at_max', (a) => String(a.exited_at ?? ''))
  const saleMin = params.get('sale_value_min')
  if (saleMin)
    filtered = filtered.filter(
      (a) => a.sale_value != null && Number(a.sale_value) >= Number(saleMin),
    )
  const saleMax = params.get('sale_value_max')
  if (saleMax)
    filtered = filtered.filter(
      (a) => a.sale_value != null && Number(a.sale_value) <= Number(saleMax),
    )
  const reasons = params.getAll('exit_reason')
  if (reasons.length > 0)
    filtered = filtered.filter((a) => reasons.includes(String(a.exit_reason ?? '')))

  const newMonth = params.get('new_month') === 'true'
  const createdMonth =
    params.get('created_month') ?? (newMonth ? todayInBogota().slice(0, 7) : null)
  if (createdMonth) {
    filtered = filtered.filter((a) => String(a.created_at ?? '').slice(0, 7) === createdMonth)
  }

  between('created_at_min', 'created_at_max', (a) => String(a.created_at ?? '').slice(0, 10))
  const createdAt = params.get('created_at')?.trim().toLowerCase()
  if (createdAt) {
    filtered = filtered.filter((a) => {
      const raw = String(a.created_at ?? '')
      if (!raw) return false
      const [y, m, d] = raw.slice(0, 10).split('-')
      const display = y && m && d ? `${d}/${m}/${y}` : ''
      return raw.toLowerCase().includes(createdAt) || display.includes(createdAt)
    })
  }

  // `?exited=true|false` of the REST list: animals given de baja, or the active ones.
  const exited = params.get('exited')
  if (exited === 'true') filtered = filtered.filter((a) => a.exit_reason != null)
  else if (exited === 'false') filtered = filtered.filter((a) => a.exit_reason == null)

  if (params.get('exclude_dead') === 'true') {
    filtered = filtered.filter((a) => String(a.health_status ?? '') !== 'fallecido')
  }

  const ordering = params.get('ordering')
  if (ordering) {
    const desc = ordering.startsWith('-')
    const field = (desc ? ordering.slice(1) : ordering) as keyof BackendAnimal
    const numeric = NUMERIC_ORDER_FIELDS.has(field)
    const codeOf = new Map(rows.map((a) => [a.id, a.code]))
    const nameOf = new Map(rows.map((a) => [a.id, a.name]))
    const valueOf = (a: BackendAnimal) => {
      const f = field as string
      if (f === 'mother__code') return a.mother ? codeOf.get(a.mother) : ''
      if (f === 'mother__name') return a.mother ? nameOf.get(a.mother) : ''
      return a[field]
    }
    filtered = [...filtered].sort((a, b) => {
      const av = valueOf(a)
      const bv = valueOf(b)
      const cmp = numeric
        ? Number(av ?? 0) - Number(bv ?? 0)
        : String(av ?? '').localeCompare(String(bv ?? ''), 'es')
      return desc ? -cmp : cmp
    })
  }

  return filtered
}

export function useAnimales() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const [error, setError] = useState<string | null>(null)
  const [activeParams, setActiveParams] = useState<URLSearchParams>(new URLSearchParams())
  const lastQuery = useRef('')

  const rawAnimals = useLiveQuery(() => db.animals.filter((r) => !r.deleted_at).toArray(), [])

  const { animals, allAnimals, total } = useMemo(() => {
    if (!rawAnimals) return { animals: [] as Animal[], allAnimals: [] as Animal[], total: 0 }

    const scoped = scopedToFacility(rawAnimals as unknown as BackendAnimal[], facilityId)
    const filtered = applyAnimalFilters(scoped, activeParams)

    return {
      animals: filtered.map((r) => fromBackend(r)),
      allAnimals: scoped.map((r) => fromBackend(r)),
      total: filtered.length,
    }
  }, [rawAnimals, activeParams, facilityId])

  const loading = rawAnimals === undefined

  const load = useCallback(async (query: string) => {
    lastQuery.current = query
    setActiveParams(new URLSearchParams(query))
    setError(null)
  }, [])

  const refetch = useCallback(() => {
    // useLiveQuery auto-refreshes: just re-apply filters
    setActiveParams(new URLSearchParams(lastQuery.current))
  }, [])

  const create = async (a: Animal) => {
    const record_id = a._uuid || crypto.randomUUID()
    const payload = toBackend(a) as Record<string, unknown>
    // Born into the facility that is on screen, or the form's own choice, or the
    // tenant's only facility. A facility is mandatory: with none this throws
    // before anything is saved or queued.
    payload.facility = resolveFacility(facilityId ? null : (payload.facility as string | null))
    await offlineMutation({
      model: 'animals',
      operation: 'create',
      record_id,
      payload: { ...payload, id: record_id },
      apiCall: () =>
        fetchWithAuth('/api/v1/animals/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const update = async (a: Animal) => {
    await assertFacilityAllows('animals', a._uuid, 'edit')
    const payload = toBackend(a) as Record<string, unknown>
    await offlineMutation({
      model: 'animals',
      operation: 'update',
      record_id: a._uuid,
      payload: { ...payload, id: a._uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/animals/${a._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  /** PATCH with a partial payload through the same online/offline path as an edit. */
  const patch = async (uuid: string, fields: Record<string, unknown>) => {
    await offlineMutation({
      model: 'animals',
      operation: 'update',
      record_id: uuid,
      payload: { ...fields, id: uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/animals/${uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fields),
        }),
      isOnline,
    })
  }

  /** Dar de baja: reason, sale value and date go together. Never a delete. */
  const registerExit = async (uuid: string, exit: ExitInput) => {
    await assertFacilityAllows('animals', uuid, 'edit')
    const row = await db.animals.get(uuid)
    await patch(uuid, exitPayload(exit, row?.health_status as string | undefined))
  }

  /** Revertir baja: clears the three exit fields. */
  const revertExit = async (uuid: string) => {
    await assertFacilityAllows('animals', uuid, 'edit')
    const row = await db.animals.get(uuid)
    await patch(uuid, revertExitPayload(row as Record<string, unknown> | undefined))
  }

  const remove = async (uuid: string) => {
    await assertFacilityAllows('animals', uuid, 'delete')
    await offlineMutation({
      model: 'animals',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/animals/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  const bulkDelete = async (uuids: string[]): Promise<BulkDeleteResult | undefined> => {
    if (isOnline) {
      try {
        const res = await fetchWithAuth('/api/v1/animals/bulk-delete/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: uuids }),
        })
        // The server answered: a rejection is shown, never queued for /sync/.
        if (!res.ok) await throwApiError(res)
        const result: BulkDeleteResult = await res.json()
        await db.animals.bulkDelete(uuids)
        return result
      } catch (e) {
        // Only a connection that dropped falls through to the outbox.
        if (!isNetworkError(e)) throw e
      }
    }
    // Offline: queue the deletes for /sync/. No server response to report yet.
    const now = new Date().toISOString()
    for (const uuid of uuids) {
      await addToOutbox('animals', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.animals.delete(uuid)
    }
    return undefined
  }

  return {
    animals,
    allAnimals,
    total,
    loading,
    error,
    load,
    refetch,
    create,
    update,
    registerExit,
    revertExit,
    remove,
    bulkDelete,
  }
}
