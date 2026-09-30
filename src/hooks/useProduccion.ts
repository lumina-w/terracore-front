import { useMemo, useCallback, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { LoteProd, BackendBatch, SupplyDiscount } from '@/features/produccion/types'
import { fromBackend, toBackend } from '@/features/produccion/produccionService'
import { fromBackend as supplyFromBackend } from '@/features/insumos/insumosService'
import type { BackendSupply, Insumo } from '@/features/insumos/types'
import { getCrops } from '@/features/cultivos/cultivosService'
import type { Crop } from '@/features/cultivos/types'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from './useOnlineStatus'

export type CreateLoteResult = {
  /** Code the backend assigned; empty while the batch waits in the outbox. */
  batchCode: string
  /** What the backend discounted from each linked supply, in the same request. */
  discounts: SupplyDiscount[]
  /**
   * True when the batch was queued instead of reaching the server. Nothing was
   * discounted yet: its supply lines keep their `supply_id`, and `POST /sync/`
   * discounts them when it creates the batch (or rejects it without stock).
   */
  offline: boolean
}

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

  // The supplies a batch can consume: the ones of the facility on screen, read
  // from Dexie like the Insumos list, so a namesake in another facility is
  // never picked. The consolidated view offers them all, as the list does.
  const rawSupplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])

  const insumos = useMemo<Insumo[]>(
    () =>
      rawSupplies
        ? scopedToFacility(rawSupplies as unknown as BackendSupply[], facilityId).map(
            supplyFromBackend,
          )
        : [],
    [rawSupplies, facilityId],
  )

  // Crops are not in Dexie (see cultivosService), so they come from the API,
  // scoped with `?facility=` the same way the Cultivos page asks for them.
  const [crops, setCrops] = useState<Crop[]>([])
  useEffect(() => {
    if (!isOnline) return
    let cancelled = false
    getCrops(facilityId)
      .then((rows) => {
        if (!cancelled) setCrops(rows)
      })
      .catch(() => {
        // Linking a crop is optional: without the list the picker stays empty.
        if (!cancelled) setCrops([])
      })
    return () => {
      cancelled = true
    }
  }, [facilityId, isOnline])

  const loading = rawBatches === undefined

  const refetch = useCallback(() => {
    /* useLiveQuery auto-refreshes */
  }, [])

  const create = async (l: LoteProd): Promise<CreateLoteResult> => {
    const record_id = l._uuid || crypto.randomUUID()
    const payload = toBackend(l) as Record<string, unknown>
    // Born into the facility that is on screen. Without this the record lands
    // with no facility and disappears from the very list it was created in.
    if (facilityId) payload.facility = facilityId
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

    if (result.offline) return { batchCode: '', discounts: [], offline: true }

    const server = (result.success ? result.data : null) as
      (BackendBatch & { insumos_descuentos?: SupplyDiscount[] }) | null
    const discounts = server?.insumos_descuentos ?? []
    // The local copy of each supply catches up now instead of on the next pull,
    // so the stock shown in the form and in Insumos matches the server.
    for (const d of discounts) {
      await db.supplies.update(d.supply_id, { quantity: d.remaining })
    }
    return { batchCode: server?.batch_code ?? '', discounts, offline: false }
  }

  /**
   * `responsible` is admin-only on PATCH: the backend answers 403 when anyone
   * else sends the key, even unchanged, so it is left out for them. Same rule
   * as `useSaludAnimal.update`.
   */
  const update = async (l: LoteProd, isAdmin = true) => {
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
