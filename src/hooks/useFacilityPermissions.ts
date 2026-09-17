import { useState, useEffect, useCallback } from 'react'
import type { FacilityPermission } from '@/features/facilities/types'
import {
  getFacilityPermissions,
  grantFacilityAccess,
  revokeFacilityAccess,
} from '@/features/facilities/facilitiesService'

/** Admin only: /facilities/permissions/ rejects any other role with a 403. */
export function useFacilityPermissions(enabled = true) {
  const [permissions, setPermissions] = useState<FacilityPermission[]>([])
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    try {
      setPermissions(await getFacilityPermissions())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const grant = async (userId: string, facilityId: string) => {
    const created = await grantFacilityAccess(userId, facilityId)
    setPermissions((prev) => [...prev, created])
    return created
  }

  const revoke = async (permissionId: string) => {
    await revokeFacilityAccess(permissionId)
    setPermissions((prev) => prev.filter((p) => p.id !== permissionId))
  }

  return { permissions, loading, error, refetch: fetchData, grant, revoke }
}
