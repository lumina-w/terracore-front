import { useState, useEffect, useCallback } from 'react'
import type { Facility, FacilityDraft } from '@/features/facilities/types'
import {
  getFacilities,
  createFacility,
  updateFacility,
  deleteFacility,
} from '@/features/facilities/facilitiesService'

/** `enabled` is for callers that mount before there is a session to query with. */
export function useFacilities(enabled = true) {
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    try {
      setFacilities(await getFacilities())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const create = async (draft: FacilityDraft) => {
    const created = await createFacility(draft)
    setFacilities((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
    return created
  }

  const update = async (id: string, draft: FacilityDraft) => {
    const updated = await updateFacility(id, draft)
    setFacilities((prev) => prev.map((f) => (f.id === id ? updated : f)))
    return updated
  }

  const remove = async (id: string) => {
    await deleteFacility(id)
    setFacilities((prev) => prev.filter((f) => f.id !== id))
  }

  return { facilities, loading, error, refetch: fetchData, create, update, remove }
}
