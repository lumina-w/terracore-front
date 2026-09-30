import { useMemo, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Insumo, BackendSupply } from '@/features/insumos/types'
import {
  fromBackend,
  toBackend,
  toBackendUpdate,
  adjustStock,
  type StockReason,
} from '@/features/insumos/insumosService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation, isNetworkError } from '@/lib/offlineMutation'
import { throwApiError } from '@/lib/apiError'
import { addToOutbox } from '@/lib/outbox'
import { useActiveFacility } from '@/context/facility-context'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from './useOnlineStatus'

export function useInsumos() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()

  const rawSupplies = useLiveQuery(() => db.supplies.filter((r) => !r.deleted_at).toArray(), [])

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
    // Born into the facility that is on screen. Without this the record lands
    // with no facility and disappears from the very list it was created in.
    const scope = facilityId ? { facility: facilityId } : {}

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
      const res = await fetchWithAuth('/api/v1/inventory/supplies/bulk-delete/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uuids }),
      })
      // The server answered: a rejection is shown, never queued for /sync/.
      if (!res.ok) await throwApiError(res)
      await db.supplies.bulkDelete(uuids)
      return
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
    const supply = await db.supplies.get(uuid)
    const currentQty = Number((supply as unknown as Record<string, unknown>)?.quantity ?? 0)
    const newQty = tipo === 'entrada' ? currentQty + cantidad : Math.max(0, currentQty - cantidad)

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

    // Offline: update quantity locally + outbox. `quantity_base` is the stock
    // this device knew before adjusting, so /sync/ applies the difference on
    // top of the server's stock instead of overwriting what another device
    // moved meanwhile (the outbox keeps the first base across adjustments).
    // `adjustment_id` makes a retried push count once.
    await db.supplies.update(uuid, { quantity: newQty, _dirty: true })
    if (supply) {
      await addToOutbox('supplies', 'update', uuid, {
        ...(supply as unknown as Record<string, unknown>),
        quantity: newQty,
        quantity_base: currentQty,
        adjustment_id: crypto.randomUUID(),
        id: uuid,
      })
    }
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
