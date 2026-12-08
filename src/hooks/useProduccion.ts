import { useMemo, useCallback } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import type { LoteProd, BackendBatch, SupplyDiscount } from '@/features/produccion/types'
import { fromBackend, toBackend } from '@/features/produccion/produccionService'
import { fromBackend as supplyFromBackend } from '@/features/insumos/insumosService'
import type { BackendSupply, Insumo } from '@/features/insumos/types'
import { useCropOptions } from '@/hooks/useCultivos'
import { fetchWithAuth } from '@/services/auth'
import { db, type SyncModelKey } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer } from '@/lib/sync'
import {
  addUpdateEffect,
  batchConsumption,
  batchDelta,
  isPendingCreation,
  purgeEffects,
  readLiveSupplies,
  refreshCreationEffect,
  setEffect,
  settleSentEffects,
  shortfalls,
  type EffectLine,
} from '@/lib/localEffects'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from '@/hooks/useWriteFacility'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { todayInBogota } from '@/lib/dates'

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

/**
 * What the server gives back to the supplies when it deletes this batch:
 * everything its lines hold. Read before the row goes. Nothing when the batch
 * never reached the server: deleting it cancels its creation, and its
 * provisional discount stops counting with it.
 */
async function batchReturn(uuid: string): Promise<EffectLine[]> {
  if (await isPendingCreation('production_batches', uuid)) return []
  const row = (await db.production_batches.get(uuid)) as Record<string, unknown> | undefined
  return batchDelta(row?.supplies_used, [])
}

/**
 * The server moved the stock of the supplies in the same request that edited
 * or deleted the batch, and its answer does not carry them: pull them now, or
 * Insumos and the forms keep the old stock until the next sync. A write queued
 * offline gets the same from the push and the pull that follows it.
 */
async function pullServerStock(): Promise<void> {
  try {
    await pullFromServer(fetchWithAuth)
  } catch (e) {
    // The batch is saved all the same; the periodic sync brings the stock.
    console.warn('[TerraCore] pull after a batch write failed', e)
  }
}

/**
 * What a void takes with it on this device: the batch's sales, its linked
 * expenses, their payments and its exits and adjustments. The server deletes
 * the synced ones itself, so their rows go and any write of theirs still
 * queued is dropped (it would only come back as a conflict); one created here
 * and never sent is simply cancelled with its outbox entry.
 */
async function dropBatchDependents(batchId: string): Promise<void> {
  const ids = (rows: { id?: unknown }[]) => new Set(rows.map((r) => String(r.id)))
  const sales = ids(await db.sales.where('batch').equals(batchId).toArray())
  const expenses = ids(await db.expenses.where('batch').equals(batchId).toArray())
  const payments = ids(
    await db.payments
      .filter(
        (p) =>
          (p.sale != null && sales.has(String(p.sale))) ||
          (p.expense != null && expenses.has(String(p.expense))),
      )
      .toArray(),
  )
  const movements = ids(await db.batch_movements.where('batch').equals(batchId).toArray())
  const groups: [SyncModelKey, Set<string>][] = [
    ['payments', payments],
    ['sales', sales],
    ['expenses', expenses],
    ['batch_movements', movements],
  ]
  for (const [model, group] of groups) {
    if (group.size === 0) continue
    await db.outbox.filter((e) => e.model === model && group.has(e.record_id)).delete()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db[model] as any).bulkDelete([...group])
  }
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
   *
   * The stock follows the batch on the server: it takes or gives back the
   * difference between the lines it has stored and the new ones, in the same
   * write, online and through `/sync/`. Nothing here adjusts a supply.
   */
  const update = async (l: LoteProd, isAdmin = true): Promise<void> => {
    await assertFacilityAllows('production_batches', l._uuid, 'edit')
    const payload = toBackend(l) as Record<string, unknown>
    if (!isAdmin) delete payload.responsible
    // Read before the write replaces the row: what this edit changes in the
    // consumption of the batch as this device knows it.
    const before = (await db.production_batches.get(l._uuid)) as Record<string, unknown> | undefined
    const delta = await batchDelta(before?.supplies_used, payload.supplies_used)
    // Before the edit is queued: an effect left by a change of this batch that
    // is no longer waiting must not count again with the new entry.
    await purgeEffects()
    const result = await offlineMutation({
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
    if (!result.offline) {
      if (delta.length > 0) await pullServerStock()
      return
    }
    // Queued. A batch whose creation still waits has consumed nothing on the
    // server yet: the edit is part of that creation, so its provisional effect
    // is recomputed from the new lines.
    const consumption = await batchConsumption(payload.supplies_used)
    if (await refreshCreationEffect('production_batches', l._uuid, consumption)) return
    // The server has the batch: it applies the difference when the edit
    // arrives. Show it now, on top of what earlier queued edits already moved.
    await addUpdateEffect('production_batches', l._uuid, delta)
  }

  const remove = async (uuid: string) => {
    await assertFacilityAllows('production_batches', uuid, 'delete')
    const toReturn = await batchReturn(uuid)
    await purgeEffects()
    // Deleting a batch that was never sent cancels its creation: the outbox
    // drops it and its provisional effect stops counting (`purgeEffects`).
    const result = await offlineMutation({
      model: 'production_batches',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/production/batches/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
    // The server gives the supplies back when it applies the delete: queued,
    // show it now; online it already did, and answered 204 with no stock.
    if (result.offline) await setEffect('production_batches', uuid, 'delete', toReturn)
    else if (toReturn.length > 0) await pullServerStock()
  }

  const bulkDelete = async (uuids: string[]) => {
    // Read before the rows go, online or not (the connection can drop midway).
    const returns = new Map<string, EffectLine[]>()
    for (const uuid of uuids) returns.set(uuid, await batchReturn(uuid))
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
        // It gave back the stock of every batch in the same request.
        if ([...returns.values()].some((lines) => lines.length > 0)) await pullServerStock()
        return
      } catch (e) {
        // Only a connection that dropped falls through to the outbox.
        if (!isNetworkError(e)) throw e
      }
    }
    const now = new Date().toISOString()
    await purgeEffects()
    for (const uuid of uuids) {
      await addToOutbox('production_batches', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.production_batches.delete(uuid)
      await setEffect('production_batches', uuid, 'delete', returns.get(uuid) ?? [])
    }
  }

  /**
   * Void a batch recorded by mistake, online or not. The server deletes its
   * sales and linked expenses (with their payments), gives its supplies back
   * and drops its exits (`void_batch`, and the same through `/sync/` when the
   * void arrives queued). This device does the same at once: the records go
   * from Dexie, and the stock returns as a provisional effect while queued.
   */
  const voidBatch = async (l: LoteProd, reason: string) => {
    await assertFacilityAllows('production_batches', l._uuid, 'edit')
    const before = (await db.production_batches.get(l._uuid)) as Record<string, unknown> | undefined
    const toReturn = await batchDelta(before?.supplies_used, [])
    await purgeEffects()
    const voidedAt = todayInBogota()
    const result = await offlineMutation({
      model: 'production_batches',
      operation: 'update',
      record_id: l._uuid,
      payload: {
        id: l._uuid,
        voided_at: voidedAt,
        void_reason: reason,
        status: 'anulado',
        ...(l.id ? { batch_code: l.id } : {}),
      },
      apiCall: () =>
        fetchWithAuth(`/api/v1/production/batches/${l._uuid}/void/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        }),
      isOnline,
    })
    // After the server took it or it was queued: a refusal leaves everything.
    await dropBatchDependents(l._uuid)
    if (!result.offline) {
      await pullServerStock()
      return
    }
    // A batch whose creation still waits is created already void and consumes
    // nothing; one the server has gives back all its lines.
    if (await refreshCreationEffect('production_batches', l._uuid, [])) return
    await addUpdateEffect('production_batches', l._uuid, toReturn)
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
    voidBatch,
  }
}
