import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { offlineMutation } from '@/lib/offlineMutation'
import { fetchWithAuth } from '@/services/auth'
import { pullFromServer } from '@/lib/sync'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

const BASE = '/api/v1/facilities/locations'
const json = { 'Content-Type': 'application/json' }

export interface Location {
  id: string
  facility: string
  name: string
}

const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0

/**
 * The places of each facility (Potrero 1, Gallinero 2), shared by Animales,
 * Cultivos, Insumos and Producción. Records keep the place as text; this is the
 * list their forms offer. Renaming a place renames it in every record on the
 * server (`facilities.services.rename_location`).
 */
export function useLocations(facility?: string | null) {
  const isOnline = useOnlineStatus()
  const rows = useLiveQuery(() => db.locations.filter((r) => !r.deleted_at).toArray(), [])

  const all = useMemo<Location[]>(
    () =>
      (rows ?? [])
        .map((r) => ({ id: r.id, facility: r.facility, name: r.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [rows],
  )
  const locations = useMemo(
    () => (facility ? all.filter((l) => l.facility === facility) : all),
    [all, facility],
  )

  /** Add a place to a facility, or return the one already named that way. */
  const ensure = async (facilityId: string, name: string): Promise<string> => {
    const trimmed = name.trim()
    const existing = all.find((l) => l.facility === facilityId && sameName(l.name, trimmed))
    if (existing) return existing.name
    const id = crypto.randomUUID()
    const payload = { facility: facilityId, name: trimmed }
    await offlineMutation({
      model: 'locations',
      operation: 'create',
      record_id: id,
      payload: { ...payload, id, created_at: new Date().toISOString() },
      apiCall: () =>
        fetchWithAuth(`${BASE}/`, { method: 'POST', headers: json, body: JSON.stringify(payload) }),
      isOnline,
    })
    return trimmed
  }

  const rename = async (id: string, name: string) => {
    const payload = { name: name.trim() }
    await offlineMutation({
      model: 'locations',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}/${id}/`, {
          method: 'PATCH',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
  }

  /**
   * Move a place to another facility. The server moves its records with it
   * (`facilities.services.move_location`); online they are pulled right away,
   * offline they follow once the change syncs.
   */
  const move = async (id: string, facilityId: string) => {
    const payload = { facility: facilityId }
    await offlineMutation({
      model: 'locations',
      operation: 'update',
      record_id: id,
      payload: { ...payload, id },
      apiCall: () =>
        fetchWithAuth(`${BASE}/${id}/`, {
          method: 'PATCH',
          headers: json,
          body: JSON.stringify(payload),
        }),
      isOnline,
    })
    if (isOnline) await pullFromServer(fetchWithAuth).catch(() => undefined)
  }

  const remove = async (id: string) => {
    await offlineMutation({
      model: 'locations',
      operation: 'delete',
      record_id: id,
      payload: { id },
      apiCall: () => fetchWithAuth(`${BASE}/${id}/`, { method: 'DELETE' }),
      isOnline,
    })
  }

  return { locations, all, loading: rows === undefined, ensure, rename, move, remove }
}
