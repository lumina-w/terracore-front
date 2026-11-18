import { useMemo, useState } from 'react'
import { FACILITY_TYPE_LABEL } from '@/features/facilities/types'
import type { FacilityType } from '@/features/facilities/types'
import { useFacilities } from '@/hooks/useFacilities'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import { useUsuarios } from '@/hooks/useUsuarios'

const TYPE_ICON: Record<FacilityType, string> = {
  farm: 'tractor',
  room: 'warehouse',
  pen: 'fence',
  other: 'shapes',
}

export const ACCESS_FILTERS = ['all', 'with', 'without'] as const
export type AccessFilter = (typeof ACCESS_FILTERS)[number]

const keyOf = (facilityId: string, userId: string) => `${facilityId}:${userId}`

/**
 * The draft of who enters each facility: the switches that differ from the
 * server, kept for every facility until `save` sends them together. Shared by
 * "Accesos por sede" and the Accesos tab of a facility's Gestionar modal.
 */
export function useFacilityAccessDraft(initialFacilityId?: string) {
  const { facilities, loading: loadingFacilities, error: facilitiesError } = useFacilities()
  const { usuarios, loading: loadingUsers, error: usersError } = useUsuarios()
  const {
    permissions,
    loading: loadingPermissions,
    error: permissionsError,
    grant,
    revoke,
  } = useFacilityPermissions()

  const [pickedId, setPickedId] = useState(initialFacilityId ?? '')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<AccessFilter>('all')
  // Only the switches that differ from the server: key -> wanted access.
  const [changes, setChanges] = useState<Map<string, boolean>>(new Map())
  const [saving, setSaving] = useState(false)

  const facilityId = facilities.some((f) => f.id === pickedId)
    ? pickedId
    : (facilities[0]?.id ?? '')
  const facility = facilities.find((f) => f.id === facilityId)

  const permissionByKey = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of permissions) map.set(keyOf(p.facility, p.user), p.id)
    return map
  }, [permissions])

  const allAccessUsers = useMemo(() => {
    const ids = new Set<string>()
    for (const u of usuarios) if (u.rol === 'Administrador') ids.add(u._uuid)
    for (const p of permissions) {
      if (p.has_all_access === true || p.user_role === 'admin') ids.add(p.user)
    }
    return ids
  }, [usuarios, permissions])

  const admins = usuarios.filter((u) => allAccessUsers.has(u._uuid))
  const members = usuarios.filter((u) => !allAccessUsers.has(u._uuid))

  const hasAccess = (fid: string, userId: string) => {
    const key = keyOf(fid, userId)
    return changes.get(key) ?? permissionByKey.has(key)
  }

  const setAccess = (userIds: string[], on: boolean) =>
    setChanges((prev) => {
      const next = new Map(prev)
      for (const id of userIds) {
        const key = keyOf(facilityId, id)
        if (permissionByKey.has(key) === on) next.delete(key)
        else next.set(key, on)
      }
      return next
    })

  // Facility names can repeat, so the dropdown labels carry the type and, if
  // still equal, a number.
  const facilityLabels = useMemo(() => {
    const seen = new Map<string, number>()
    return facilities.map((f) => {
      const base = `${f.name} (${FACILITY_TYPE_LABEL[f.type]})`
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      return { id: f.id, label: n > 1 ? `${base} ${n}` : base, icon: TYPE_ICON[f.type] }
    })
  }, [facilities])
  const labelOf = (id: string) => facilityLabels.find((l) => l.id === id)?.label ?? ''
  const iconsByLabel = Object.fromEntries(facilityLabels.map((l) => [l.label, l.icon]))

  const q = query.trim().toLowerCase()
  const visible = members.filter((u) => {
    if (q && ![u.nombre, u.correo].some((v) => (v ?? '').toLowerCase().includes(q))) return false
    if (filter === 'all') return true
    return hasAccess(facilityId, u._uuid) === (filter === 'with')
  })
  const grantAllLabel = `Dar acceso a ${visible.length === 1 ? '1 usuario' : `${visible.length} usuarios`}`
  const revokeAllLabel = `Quitar acceso a ${visible.length === 1 ? '1 usuario' : `${visible.length} usuarios`}`
  const withAccess = members.filter((u) => hasAccess(facilityId, u._uuid)).length
  const pendingFacilities = new Set([...changes.keys()].map((k) => k.split(':')[0])).size

  const loading = loadingFacilities || loadingUsers || loadingPermissions
  const error = facilitiesError ?? usersError ?? permissionsError

  /** Send every change; throws on the first refusal and keeps the rest pending. */
  const save = async () => {
    for (const [key, on] of changes) {
      const [fid, userId] = key.split(':')
      if (on) await grant(userId, fid)
      else {
        const id = permissionByKey.get(key)
        if (id) await revoke(id)
      }
      setChanges((prev) => {
        const next = new Map(prev)
        next.delete(key)
        return next
      })
    }
  }

  return {
    facilities,
    usuarios,
    facilityId,
    facility,
    setPickedId,
    query,
    setQuery,
    filter,
    setFilter,
    changes,
    saving,
    setSaving,
    admins,
    members,
    hasAccess,
    setAccess,
    facilityLabels,
    labelOf,
    iconsByLabel,
    visible,
    grantAllLabel,
    revokeAllLabel,
    withAccess,
    pendingFacilities,
    loading,
    error,
    save,
    isPending: (userId: string) => changes.has(keyOf(facilityId, userId)),
  }
}

export type FacilityAccessDraft = ReturnType<typeof useFacilityAccessDraft>
