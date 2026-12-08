import { useMemo, useCallback } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Insumo, BackendSupply } from '@/features/insumos/types'
import {
  fromBackend,
  toBackend,
  toBackendUpdate,
  adjustStock,
  queueStockAdjustment,
  type StockReason,
} from '@/features/insumos/insumosService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { readLiveSupplies } from '@/lib/localEffects'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from '@/hooks/useWriteFacility'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export function useInsumos() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()

  // With the provisional stock effects of records still waiting to sync on top.
  const rawSupplies = useLiveQuery(() => readLiveSupplies(), [])

  const insumos = useMemo(
    () =>
      rawSupplies
        ? scopedToFacility(rawSupplies as unknown as BackendSupply[], facilityId).map(fromBackend)
        : ([] as Insumo[]),
    [rawSupplies, facilityId],
  )

  const loading = rawSupplies === undefined

  const refetch = useCallback(() => {
    /* useLiveQuery auto-refreshes */
  }, [])

  const create = async (i: Insumo) => {
    const now = new Date().toISOString()
    // Born into the facility that is on screen, or the form's own choice, or the
    // tenant's only facility. A facility is mandatory: with none this throws
    // before anything is saved or queued.
    const scope = { facility: resolveFacility(facilityId ? null : i.facility) }

    if (isOnline) {
      let created = false
      try {
        // One request: the backend records a quantity > 0 as the supply's
        // "Inventario inicial" movement in the same transaction as the create,
        // so there is no second call that can fail after the supply exists.
        const createRes = await fetchWithAuth('/api/v1/inventory/supplies/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...toBackend(i), ...scope }),
        })
        if (!createRes.ok) await throwApiError(createRes)
        created = true
        const serverRecord = await createRes.json()
        await db.supplies.put({ ...serverRecord, _dirty: false, _synced_at: now })
        return
      } catch (e) {
        // Only a create that never reached the server falls through to the
        // outbox. A rejection, or a failure after the server already saved the
        // supply, is shown: queuing it would replay it through /sync/.
        if (created || !isNetworkError(e)) throw e
      }
    }

    // Offline: store with full quantity so sync sends the right value
    const tempId = i._uuid || crypto.randomUUID()
    const payload = { ...toBackend(i), ...scope } as Record<string, unknown>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.supplies as any).put({
      ...payload,
      id: tempId,
      _dirty: true,
      _synced_at: null,
      updated_at: now,
      deleted_at: null,
      version: 1,
    })
    await addToOutbox('supplies', 'create', tempId, { ...payload, id: tempId })
  }

  const update = async (i: Insumo) => {
    await assertFacilityAllows('supplies', i._uuid, 'edit')
    // Neither the PATCH nor the outbox carry quantity: stock only changes
    // through a stock movement. /sync/ turns a quantity it receives into an
    // "Ajuste manual" against the server's stock, so a stale local quantity
    // sent along with an edit would undo someone else's movement. The offline
    // path merges the edit into the Dexie row, which keeps its quantity.
    const body = toBackendUpdate(i)
    await offlineMutation({
      model: 'supplies',
      operation: 'update',
      record_id: i._uuid,
      payload: { ...body, id: i._uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/inventory/supplies/${i._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      isOnline,
    })
  }

  const remove = async (uuid: string) => {
    await assertFacilityAllows('supplies', uuid, 'delete')
    await offlineMutation({
      model: 'supplies',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/inventory/supplies/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  const bulkDelete = async (uuids: string[]) => {
    if (isOnline) {
      try {
        const res = await fetchWithAuth('/api/v1/inventory/supplies/bulk-delete/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: uuids }),
        })
        // The server answered: a rejection is shown, never queued for /sync/.
        if (!res.ok) await throwApiError(res)
        await db.supplies.bulkDelete(uuids)
        return
      } catch (e) {
        // Only a connection that dropped falls through to the outbox.
        if (!isNetworkError(e)) throw e
      }
    }
    const now = new Date().toISOString()
    for (const uuid of uuids) {
      await addToOutbox('supplies', 'delete', uuid, { id: uuid, deleted_at: now })
      await db.supplies.delete(uuid)
    }
  }

  const patchNote = async (uuid: string, nota: string) => {
    // Only the note: the offline path merges it into the Dexie row, and a
    // quantity in the outbox would reach /sync/ as a stock adjustment.
    const payload: Record<string, unknown> = { nota, id: uuid }
    await offlineMutation({
      model: 'supplies',
      operation: 'update',
      record_id: uuid,
      payload,
      apiCall: () =>
        fetchWithAuth(`/api/v1/inventory/supplies/${uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nota }),
        }),
      isOnline,
    })
  }

  const adjust = async (
    uuid: string,
    tipo: 'entrada' | 'salida',
    cantidad: number,
    nota: string,
    reason?: StockReason,
  ) => {
    await assertFacilityAllows('supplies', uuid, 'edit')
    if (isOnline) {
      try {
        // adjustStock writes the stock the server answered into Dexie.
        await adjustStock(uuid, tipo, cantidad, nota, reason)
        return
      } catch (e) {
        // Only a network failure falls through to the offline path.
        if (!isNetworkError(e)) throw e
      }
    }

    // Offline: update quantity locally + outbox (see `queueStockAdjustment`).
    await queueStockAdjustment(uuid, tipo, cantidad)
  }

  return {
    insumos,
    loading,
    error: null as string | null,
    refetch,
    create,
    update,
    remove,
    bulkDelete,
    patchNote,
    adjust,
  }
}
