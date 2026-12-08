import { useMemo, useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Facility, FacilityDraft } from '@/features/facilities/types'
import {
  facilityFromRow,
  offlineFacilityLimitError,
  toFacilityError,
} from '@/features/facilities/facilitiesService'
import { fetchWithAuth } from '@/services/auth'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { TENANT_STATUS_CHANGED } from '@/lib/operation'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

/** `limits.facilities` of /billing/status/ counts the rows: ask for it again. */
function refreshLimits() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
}

const BASE = '/api/v1/facilities/'

/**
 * The facilities of the tenant, read from Dexie: they are a synced model
 * (`/sync/` key `facilities`), so creating, editing, activating and deleting
 * work offline and reach the server when the connection returns. `enabled` is
 * for callers that mount before there is a session.
 */
export function useFacilities(enabled = true) {
  const isOnline = useOnlineStatus()
  const rows = useLiveQuery(() => db.facilities.filter((r) => !r.deleted_at).toArray(), [])

  const facilities = useMemo<Facility[]>(
    () =>
      enabled && rows
        ? rows
            .map((r) => facilityFromRow(r as unknown as Record<string, unknown>))
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [rows, enabled],
  )
  const loading = enabled && rows === undefined

  const refetch = useCallback(async () => {
    /* useLiveQuery refreshes by itself */
  }, [])

  const create = async (draft: FacilityDraft) => {
    // Without a connection the server cannot count: the last known cap does.
    if (!isOnline) {
      const blocked = offlineFacilityLimitError(facilities.length)
      if (blocked) throw blocked
    }
    const record_id = crypto.randomUUID()
    try {
      await offlineMutation({
        model: 'facilities',
        operation: 'create',
        record_id,
        payload: { ...draft, id: record_id },
        apiCall: () =>
          fetchWithAuth(BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(draft),
          }),
        isOnline,
      })
    } catch (e) {
      throw toFacilityError(e)
    }
    refreshLimits()
    const row = await db.facilities.get(record_id)
    return facilityFromRow((row ?? { ...draft, id: record_id }) as Record<string, unknown>)
  }

  const update = async (id: string, draft: FacilityDraft) => {
    await offlineMutation({
      model: 'facilities',
      operation: 'update',
      record_id: id,
      payload: { ...draft, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}${id}/`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        }),
      isOnline,
    })
    const row = await db.facilities.get(id)
    return facilityFromRow((row ?? { ...draft, id }) as Record<string, unknown>)
  }

  const remove = async (id: string) => {
    await offlineMutation({
      model: 'facilities',
      operation: 'delete',
      record_id: id,
      payload: { id, deleted_at: new Date().toISOString() },
      apiCall: () => fetchWithAuth(`${BASE}${id}/`, { method: 'DELETE' }),
      isOnline,
    })
    refreshLimits()
  }

  return { facilities, loading, error: null as string | null, refetch, create, update, remove }
}
