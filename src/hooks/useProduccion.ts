import { useMemo, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { LoteProd, BackendBatch } from '@/features/produccion/types'
import { fromBackend, toBackend } from '@/features/produccion/produccionService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from './useOnlineStatus'

export function useProduccion() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()

  const rawBatches = useLiveQuery(
    () => db.production_batches.filter((r) => !r.deleted_at).toArray(),
    [],
  )

  const lotes = useMemo(
    () =>
      rawBatches
        ? scopedToFacility(rawBatches as unknown as BackendBatch[], facilityId).map(fromBackend)
        : ([] as LoteProd[]),
    [rawBatches, facilityId],
  )

  const loading = rawBatches === undefined

  const refetch = useCallback(() => {
    /* useLiveQuery auto-refreshes */
  }, [])

  const create = async (l: LoteProd) => {
    const record_id = l._uuid || crypto.randomUUID()
    const payload = toBackend(l) as Record<string, unknown>
    // Born into the facility that is on screen. Without this the record lands
    // with no facility and disappears from the very list it was created in.
    if (facilityId) payload.facility = facilityId
    await offlineMutation({
      model: 'production_batches',
      operation: 'create',
      record_id,
      payload: { ...payload, id: record_id },
      apiCall: () =>
        fetchWithAuth('/api/v1/production/batches/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const update = async (l: LoteProd) => {
    const payload = toBackend(l) as Record<string, unknown>
    await offlineMutation({
      model: 'production_batches',
      operation: 'update',
      record_id: l._uuid,
      payload: { ...payload, id: l._uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/production/batches/${l._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (uuid: string) => {
    await offlineMutation({
      model: 'production_batches',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/production/batches/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  const bulkDelete = async (uuids: string[]) => {
    if (isOnline) {
      const res = await fetchWithAuth('/api/v1/production/batches/bulk-delete/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uuids }),
      })
      // The server answered: a rejection is shown, never queued for /sync/.
      if (!res.ok) await throwApiError(res)
      await db.production_batches.bulkDelete(uuids)
      return
    }
    const now = new Date().toISOString()
    for (const uuid of uuids) {
      await addToOutbox('production_batches', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.production_batches.delete(uuid)
    }
  }

  return {
    lotes,
    loading,
    error: null as string | null,
    refetch,
    create,
    update,
    remove,
    bulkDelete,
  }
}
