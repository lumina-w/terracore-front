import { useMemo, useState, useCallback, useRef } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Animal, BackendAnimal } from '@/features/animales/types'
import { fromBackend, toBackend } from '@/features/animales/animalesService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from './useOnlineStatus'

export function useAnimales() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const [error, setError] = useState<string | null>(null)
  const [activeParams, setActiveParams] = useState<URLSearchParams>(new URLSearchParams())
  const lastQuery = useRef('')

  const rawAnimals = useLiveQuery(() => db.animals.filter((r) => !r.deleted_at).toArray(), [])

  const { animals, total } = useMemo(() => {
    if (!rawAnimals) return { animals: [] as Animal[], total: 0 }

    let filtered = scopedToFacility(rawAnimals as unknown as BackendAnimal[], facilityId)

    const search = activeParams.get('search')?.toLowerCase()
    if (search) {
      filtered = filtered.filter(
        (a) =>
          String(a.name ?? '')
            .toLowerCase()
            .includes(search) ||
          String(a.code ?? '')
            .toLowerCase()
            .includes(search),
      )
    }

    const healthStatus = activeParams.get('health_status')
    if (healthStatus) {
      filtered = filtered.filter((a) => String(a.health_status ?? '') === healthStatus)
    }

    const type = activeParams.get('type')
    if (type) {
      filtered = filtered.filter((a) => String(a.type ?? '') === type)
    }

    return {
      animals: filtered.map((r) => fromBackend(r)),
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
    // useLiveQuery auto-refreshes — just re-apply filters
    setActiveParams(new URLSearchParams(lastQuery.current))
  }, [])

  const create = async (a: Animal) => {
    const record_id = a._uuid || crypto.randomUUID()
    const payload = toBackend(a) as Record<string, unknown>
    // Born into the facility that is on screen. Without this the record lands
    // with no facility and disappears from the very list it was created in.
    if (facilityId) payload.facility = facilityId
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

  const remove = async (uuid: string) => {
    await offlineMutation({
      model: 'animals',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/animals/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  const bulkDelete = async (uuids: string[]) => {
    if (isOnline) {
      const res = await fetchWithAuth('/api/v1/animals/bulk-delete/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uuids }),
      })
      // The server answered: a rejection is shown, never queued for /sync/.
      if (!res.ok) await throwApiError(res)
      await db.animals.bulkDelete(uuids)
      return
    }
    // Offline: queue the deletes for /sync/.
    const now = new Date().toISOString()
    for (const uuid of uuids) {
      await addToOutbox('animals', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.animals.delete(uuid)
    }
  }

  return { animals, total, loading, error, load, refetch, create, update, remove, bulkDelete }
}
