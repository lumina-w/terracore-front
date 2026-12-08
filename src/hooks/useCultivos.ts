import { useMemo, useCallback } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Crop, CropClosure, CropDraft, PartialLoss } from '@/features/cultivos/types'
import {
  closurePayload,
  cropFromRow,
  cropToPayload,
  filterCropsLocally,
  partialLossesPayload,
  reopenPayload,
  type CropListFilters,
} from '@/features/cultivos/cultivosService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from '@/hooks/useWriteFacility'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export interface BulkRemoveResult {
  deleted: string[]
  failed: { id: string; error: unknown }[]
}

const BASE = '/api/v1/crops/'

/**
 * The crops of the facility on screen, read from Dexie like Animales: they are
 * a synced model (`/sync/` key `crops`), so every action works offline and
 * reaches the server when the connection returns. `enabled` is kept for the
 * callers that mount before there is a session.
 */
export function useCultivos(filters: CropListFilters = {}, enabled = true) {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()
  const { search, type, status, closed } = filters

  const rows = useLiveQuery(() => db.crops.filter((r) => !r.deleted_at).toArray(), [])

  const crops = useMemo<Crop[]>(() => {
    if (!enabled || !rows) return []
    const scoped = scopedToFacility(rows as unknown as Record<string, unknown>[], facilityId)
    return filterCropsLocally(scoped.map(cropFromRow), { search, type, status, closed }).sort(
      (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
    )
  }, [rows, enabled, facilityId, search, type, status, closed])

  const loading = enabled && rows === undefined

  const refetch = useCallback(async () => {
    /* useLiveQuery refreshes by itself */
  }, [])

  // Born into the facility that is on screen: without it a new crop lands
  // unassigned and vanishes from the list it was created in.
  const create = async (draft: CropDraft) => {
    const record_id = crypto.randomUUID()
    const payload = cropToPayload({
      ...draft,
      facility: resolveFacility(draft.facility ?? facilityId),
    })
    const result = await offlineMutation({
      model: 'crops',
      operation: 'create',
      record_id,
      payload: { ...payload, id: record_id },
      apiCall: () =>
        fetchWithAuth(BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    const saved = (result.success && (result as { data?: unknown }).data) as
      Record<string, unknown> | undefined
    const row = saved && typeof saved === 'object' ? saved : await db.crops.get(record_id)
    return cropFromRow((row ?? { ...payload, id: record_id }) as Record<string, unknown>)
  }

  const update = (id: string, draft: CropDraft) => patch(id, cropToPayload(draft))

  /** A PATCH of some fields, online or through the outbox; returns the row as it is now. */
  const patch = async (id: string, payload: Record<string, unknown>) => {
    await assertFacilityAllows('crops', id, 'edit')
    await offlineMutation({
      model: 'crops',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}${id}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    const row = await db.crops.get(id)
    return cropFromRow((row ?? { ...payload, id }) as Record<string, unknown>)
  }

  /**
   * "Cerrar ciclo": the crop leaves the active area without being deleted, so its
   * history and its production batches stay. Reason and date travel together.
   */
  const closeCycle = (id: string, closure: CropClosure) => patch(id, closurePayload(closure))

  /** "Reabrir ciclo": clears the closure, the crop is active again. */
  const reopenCycle = (id: string) => patch(id, reopenPayload())

  /** Writes the whole list of partial losses (adding one is the old list plus it). */
  const savePartialLosses = (id: string, losses: PartialLoss[]) =>
    patch(id, partialLossesPayload(losses))

  const remove = async (id: string) => {
    await assertFacilityAllows('crops', id, 'delete')
    await offlineMutation({
      model: 'crops',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${BASE}${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  /**
   * Deletes several crops. There is no bulk endpoint for crops, so each one goes
   * on its own (online, or queued in the outbox offline) and the ones that fail
   * are reported back instead of aborting the rest.
   */
  const bulkRemove = async (ids: string[]): Promise<BulkRemoveResult> => {
    const results = await Promise.allSettled(ids.map((id) => remove(id)))
    const deleted: string[] = []
    const failed: BulkRemoveResult['failed'] = []
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') deleted.push(ids[i])
      else failed.push({ id: ids[i], error: r.reason })
    })
    return { deleted, failed }
  }

  return {
    crops,
    loading,
    error: null as string | null,
    refetch,
    create,
    update,
    closeCycle,
    reopenCycle,
    savePartialLosses,
    remove,
    bulkRemove,
  }
}

/**
 * The crops a record can point at (the batch form of Producción), from Dexie:
 * the ones of the facility on screen, offline included. Closed crops are in the
 * list too (a batch already linked to one must still show it); the form offers only
 * the open ones and those that closed on or after the batch date.
 */
export function useCropOptions(): Crop[] {
  const { facilityId } = useActiveFacility()
  const rows = useLiveQuery(() => db.crops.filter((r) => !r.deleted_at).toArray(), [])
  return useMemo(
    () =>
      rows
        ? scopedToFacility(rows as unknown as Record<string, unknown>[], facilityId).map(
            cropFromRow,
          )
        : [],
    [rows, facilityId],
  )
}
