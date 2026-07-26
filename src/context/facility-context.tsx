import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/context/auth-context'
import type { Facility } from '@/features/facilities/types'
import { useFacilities } from '@/hooks/useFacilities'

const STORAGE_KEY = 'tc_active_facility'

export type FacilityContextValue = {
  /** null means consolidated: every facility, which is what the API returns with no filter. */
  facilityId: string | null
  setFacilityId: (id: string | null) => void
  activeFacility: Facility | null
  facilities: Facility[]
  loading: boolean
}

const FacilityContext = createContext<FacilityContextValue>({
  facilityId: null,
  setFacilityId: () => {},
  activeFacility: null,
  facilities: [],
  loading: false,
})

function readStored(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(STORAGE_KEY)
}

export function FacilityProvider({ children }: { children: React.ReactNode }) {
  // Mounted above the router, so it also renders on /login, where there is no
  // session yet and asking for facilities would just earn a 401.
  const { token } = useAuth()
  const { facilities, loading } = useFacilities(!!token)
  const [facilityId, setFacilityIdState] = useState<string | null>(readStored)

  const setFacilityId = useCallback((id: string | null) => {
    setFacilityIdState(id)
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
  }, [])

  // A stored id can point at a facility that was deleted, or that belongs to
  // another account after a re-login. Sending it would earn a 400 on every
  // request, so it is dropped as soon as the real list arrives.
  useEffect(() => {
    if (loading || facilityId === null) return
    if (!facilities.some(f => f.id === facilityId)) setFacilityId(null)
  }, [loading, facilities, facilityId, setFacilityId])

  const value = useMemo<FacilityContextValue>(() => ({
    facilityId,
    setFacilityId,
    activeFacility: facilities.find(f => f.id === facilityId) ?? null,
    facilities,
    loading,
  }), [facilityId, setFacilityId, facilities, loading])

  return <FacilityContext.Provider value={value}>{children}</FacilityContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useActiveFacility(): FacilityContextValue {
  return useContext(FacilityContext)
}
