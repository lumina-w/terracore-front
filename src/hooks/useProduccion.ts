import { useMemo, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { LoteProd, BackendBatch, SupplyDiscount } from '@/features/produccion/types'
import { fromBackend, toBackend } from '@/features/produccion/produccionService'
import { fromBackend as supplyFromBackend } from '@/features/insumos/insumosService'
import type { BackendSupply, Insumo } from '@/features/insumos/types'
import { useCropOptions } from './useCultivos'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import {
  batchConsumption,
  readLiveSupplies,
  refreshCreationEffect,
  setEffect,
  settleSentEffects,
  shortfalls,
} from '@/lib/localEffects'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from './useWriteFacility'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from './useOnlineStatus'

export type CreateLoteResult = {
  /** Code the backend assigned; empty while the batch waits in the outbox. */
  batchCode: string
  /** What the backend discounted from each linked supply, in the same request. */
  discounts: SupplyDiscount[]
  /**
   * True when the batch was queued instead of reaching the server. Its supply
   * lines keep their `supply_id`, and `POST /sync/` discounts them when it
   * creates the batch (or rejects it without stock). Meanwhile the discount is
   * already shown on this device as a provisional effect (`lib/localEffects.ts`).
   */
  offline: boolean
  /** Offline only: supplies the batch takes more of than this device shows in stock. */
  shortages?: { name: string; available: number; requested: number }[]
}

export function useProduccion() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()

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

  // The supplies a batch can consume: the ones of the facility on screen, read
  // from Dexie like the Insumos list, so a namesake in another facility is
  // never picked. The consolidated view offers them all, as the list does.
  // With the provisional effects of what is still waiting to sync on top.
  const rawSupplies = useLiveQuery(() => readLiveSupplies(), [])

  const insumos = useMemo<Insumo[]>(
    () =>
      rawSupplies
        ? scopedToFacility(rawSupplies as unknown as BackendSupply[], facilityId).map(
            supplyFromBackend,
          )
        : [],
    [rawSupplies, facilityId],
  )

  // The crops a batch can point at, from Dexie like everything else here.
  const crops = useCropOptions()

  const loading = rawBatches === undefined

  const refetch = useCallback(() => {
    /* useLiveQuery auto-refreshes */
  }, [])

  const create = async (l: LoteProd): Promise<CreateLoteResult> => {
    const record_id = l._uuid || crypto.randomUUID()
    const payload = toBackend(l) as Record<string, unknown>
    // Born into the facility that is on screen, or the form's own choice, or the
    // tenant's only facility. A facility is mandatory: with none this throws
    // before anything is saved or queued.
    payload.facility = resolveFacility(facilityId ? null : (payload.facility as string | null))
    // What the batch will consume, read before it is queued so it is not counted
    // against itself in the shortage check.
    const consumption = await batchConsumption(payload.supplies_used)
    const short = await shortfalls(consumption)
    const result = await offlineMutation({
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

    if (result.offline) {
      // The server consumes the supplies when it applies this creation: show it
      // now. It counts while the creation waits in the outbox, and goes when the
      // server's stock arrives or the server rejects the batch.
      await setEffect('production_batches', record_id, 'create', consumption)
      const shortages: NonNullable<CreateLoteResult['shortages']> = []
      for (const sf of short) {
        const row = await db.supplies.get(sf.supply_id)
        shortages.push({
          name: String(row?.name ?? ''),
          available: sf.available,
          requested: sf.requested,
        })
      }
      return { batchCode: '', discounts: [], offline: true, shortages }
    }

    const server = (result.success ? result.data : null) as
      (BackendBatch & { insumos_descuentos?: SupplyDiscount[] }) | null
    const discounts = server?.insumos_descuentos ?? []
    // The local copy of each supply catches up now instead of on the next pull,
    // so the stock shown in the form and in Insumos matches the server.
    for (const d of discounts) {
      await db.supplies.update(d.supply_id, { quantity: d.remaining })
      await settleSentEffects([d.supply_id])
    }
    return { batchCode: server?.batch_code ?? '', discounts, offline: false }
  }

  /**
   * `responsible` is admin-only on PATCH: the backend answers 403 when anyone
   * else sends the key, even unchanged, so it is left out for them. Same rule
   * as `useSaludAnimal.update`.
   */
  const update = async (l: LoteProd, isAdmin = true): Promise<{ stockHandled: boolean }> => {
    const payload = toBackend(l) as Record<string, unknown>
    if (!isAdmin) delete payload.responsible
    await offlineMutation({
      model: 'production_batches',
      operation: 'update',
      record_id: l._uuid,
      // The queued copy keeps the code the backend already gave the batch, so
      // the row does not lose it on screen while it waits. `/sync/` writes it
      // back unchanged; it never generates a new one on update.
      payload: { ...payload, id: l._uuid, ...(l.id ? { batch_code: l.id } : {}) },
      apiCall: () =>
        fetchWithAuth(`/api/v1/production/batches/${l._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    // A batch whose creation still waits in the outbox has not consumed anything
    // on the server yet: the edit is part of that creation, so the provisional
    // effect is recomputed from the new lines and the caller must not also
    // adjust the stock supply by supply (the server would count it twice).
    const stockHandled = await refreshCreationEffect(
      'production_batches',
      l._uuid,
      await batchConsumption(payload.supplies_used),
    )
    return { stockHandled }
  }

  const remove = async (uuid: string) => {
    // Deleting a batch that was never sent cancels its creation: the outbox
    // drops it and its provisional effect stops counting (`purgeEffects`).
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
      try {
        const res = await fetchWithAuth('/api/v1/production/batches/bulk-delete/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: uuids }),
        })
        // The server answered: a rejection is shown, never queued for /sync/.
        if (!res.ok) await throwApiError(res)
        await db.production_batches.bulkDelete(uuids)
        return
      } catch (e) {
        // Only a connection that dropped falls through to the outbox.
        if (!isNetworkError(e)) throw e
      }
    }
    const now = new Date().toISOString()
    for (const uuid of uuids) {
      await addToOutbox('production_batches', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.production_batches.delete(uuid)
    }
  }

  return {
    lotes,
    insumos,
    crops,
    loading,
    error: null as string | null,
    refetch,
    create,
    update,
    remove,
    bulkDelete,
  }
}
