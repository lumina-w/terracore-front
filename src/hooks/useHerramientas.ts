import { useMemo, useCallback } from 'react'
import { assertFacilityAllows } from '@/lib/facilityLock'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Herramienta, BackendTool } from '@/features/herramientas/types'
import {
  bulkDeleteHerramientas,
  fromBackend,
  toBackend,
} from '@/features/herramientas/herramientasService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { useActiveFacility } from '@/context/facility-context'
import { useWriteFacility } from '@/hooks/useWriteFacility'
import { scopedToFacility } from '@/features/facilities/facilitiesService'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export function useHerramientas() {
  const isOnline = useOnlineStatus()
  const { facilityId } = useActiveFacility()
  const resolveFacility = useWriteFacility()

  const rawTools = useLiveQuery(() => db.tools.filter((r) => !r.deleted_at).toArray(), [])

  const herramientas = useMemo(
    () =>
      rawTools
        ? scopedToFacility(rawTools as unknown as BackendTool[], facilityId).map(fromBackend)
        : ([] as Herramienta[]),
    [rawTools, facilityId],
  )

  const loading = rawTools === undefined

  const refetch = useCallback(() => {
    /* useLiveQuery auto-refreshes */
  }, [])

  const create = async (h: Herramienta) => {
    const record_id = h._uuid || crypto.randomUUID()
    const payload = toBackend(h) as Record<string, unknown>
    // Born into the facility that is on screen, or the form's own choice, or the
    // tenant's only facility. A facility is mandatory: with none this throws
    // before anything is saved or queued.
    payload.facility = resolveFacility(facilityId ? null : (payload.facility as string | null))
    await offlineMutation({
      model: 'tools',
      operation: 'create',
      record_id,
      payload: { ...payload, id: record_id },
      apiCall: () =>
        fetchWithAuth('/api/v1/inventory/tools/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const update = async (h: Herramienta) => {
    await assertFacilityAllows('tools', h._uuid, 'edit')
    const payload = toBackend(h) as Record<string, unknown>
    await offlineMutation({
      model: 'tools',
      operation: 'update',
      record_id: h._uuid,
      payload: { ...payload, id: h._uuid },
      apiCall: () =>
        fetchWithAuth(`/api/v1/inventory/tools/${h._uuid}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  const remove = async (uuid: string) => {
    await assertFacilityAllows('tools', uuid, 'delete')
    await offlineMutation({
      model: 'tools',
      operation: 'delete',
      record_id: uuid,
      payload: { id: uuid, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`/api/v1/inventory/tools/${uuid}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  const bulkDelete = (uuids: string[]) => bulkDeleteHerramientas(uuids, isOnline)

  return {
    herramientas,
    loading,
    error: null as string | null,
    refetch,
    create,
    update,
    remove,
    bulkDelete,
  }
}
