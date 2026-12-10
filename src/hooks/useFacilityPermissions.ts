import { useDataSynced } from '@/hooks/useDataSynced'
import { useState, useEffect, useCallback } from 'react'
import type { FacilityPermission } from '@/features/facilities/types'
import {
  getFacilityPermissions,
  grantFacilityAccess,
  revokeFacilityAccess,
} from '@/features/facilities/facilitiesService'
import { getStoredToken } from '@/services/auth'
import { ownerFromToken } from '@/lib/localData'
import { requestFullPull } from '@/lib/sync'

/**
 * An access granted to or revoked from the user of this device changes what
 * they may see offline: the incremental pull never brings the rows of a
 * facility gained, nor says which rows a facility lost took with it, so the
 * next sync pulls everything (`requestFullPull`).
 */
async function onAccessChanged(userId: string | undefined): Promise<void> {
  const owner = ownerFromToken(getStoredToken())
  if (!userId || !owner?.endsWith(`:${userId}`)) return
  try {
    await requestFullPull()
  } catch (e) {
    // The access did change on the server: a failure here only delays the
    // cleanup until the daily full pull, it is no error of the change.
    console.error('[TerraCore] could not ask for a full pull:', e)
  }
}

export const FACILITY_PERMISSIONS_CHANGED = 'tc:facility-permissions-changed'

type PermissionChangeDetail =
  { type: 'grant'; permission: FacilityPermission } | { type: 'revoke'; permissionId: string }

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
  useDataSynced(() => {
    void fetchData()
  })
  useEffect(() => {
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<PermissionChangeDetail>).detail
      if (!detail) {
        void fetchData()
        return
      }
      if (detail.type === 'grant') {
        setPermissions((prev) =>
          prev.some((p) => p.id === detail.permission.id) ? prev : [...prev, detail.permission],
        )
      } else if (detail.type === 'revoke') {
        setPermissions((prev) => prev.filter((p) => p.id !== detail.permissionId))
      }
    }
    window.addEventListener(FACILITY_PERMISSIONS_CHANGED, onChanged)
    return () => window.removeEventListener(FACILITY_PERMISSIONS_CHANGED, onChanged)
  }, [fetchData])

  const grant = async (userId: string, facilityId: string) => {
    const created = await grantFacilityAccess(userId, facilityId)
    setPermissions((prev) => (prev.some((p) => p.id === created.id) ? prev : [...prev, created]))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<PermissionChangeDetail>(FACILITY_PERMISSIONS_CHANGED, {
          detail: { type: 'grant', permission: created },
        }),
      )
    }
    await onAccessChanged(userId)
    return created
  }

  const revoke = async (permissionId: string) => {
    await revokeFacilityAccess(permissionId)
    const revoked = permissions.find((p) => p.id === permissionId)
    setPermissions((prev) => prev.filter((p) => p.id !== permissionId))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<PermissionChangeDetail>(FACILITY_PERMISSIONS_CHANGED, {
          detail: { type: 'revoke', permissionId },
        }),
      )
    }
    await onAccessChanged(revoked?.user)
  }

  return { permissions, loading, error, refetch: fetchData, grant, revoke }
}
