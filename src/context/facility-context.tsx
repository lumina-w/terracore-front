import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/context/auth-context'
import type { Facility } from '@/features/facilities/types'
import { useFacilities } from '@/hooks/useFacilities'

const STORAGE_KEY = 'tc_active_facility'
// Set when the user picks "Todas las sedes" on purpose, so a plan that opens on one
// facility (Profesional, Enterprise) does not pick one again over that choice.
const ALL_CHOSEN_KEY = 'tc_facility_all_chosen'

export type FacilityContextValue = {
  /** null means consolidated: every facility, which is what the API returns with no filter. */
  facilityId: string | null
  setFacilityId: (id: string | null) => void
  /** The consolidated view was picked by the user, not just left empty. */
  consolidatedChosen?: boolean
  activeFacility: Facility | null
  facilities: Facility[]
  loading: boolean
}

const FacilityContext = createContext<FacilityContextValue>({
  facilityId: null,
  setFacilityId: () => {},
  consolidatedChosen: false,
  activeFacility: null,
  facilities: [],
  loading: false,
})

function readStored(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(STORAGE_KEY)
}

function readAllChosen(): boolean {
  if (typeof window === 'undefined') return false
  return localStorage.getItem(ALL_CHOSEN_KEY) === '1'
}

/**
 * The facilities a user could actually pick from the header: never an
 * inactive one. Exported so `HeaderFacilityPicker` filters its options with the
 * same rule `canChooseFacility` uses to decide whether to show itself.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function pickableFacilities(facilities: Facility[]): Facility[] {
  return facilities.filter((f) => f.is_active)
}

/**
 * Whether there is a scope to choose between. With fewer than two pickable
 * (active) facilities the consolidated view is the only view, which is also
 * the condition the header picker hides itself on. An inactive facility does
 * not count: it cannot be picked, so it cannot be what makes the choice
 * meaningful.
 */
function canChooseFacility(facilities: Facility[], loading: boolean): boolean {
  return !loading && pickableFacilities(facilities).length >= 2
}

export function FacilityProvider({ children }: { children: React.ReactNode }) {
  // Mounted above the router, so it also renders on /login, where there is no
  // session yet and asking for facilities would just earn a 401.
  const { token } = useAuth()
  const { facilities, loading } = useFacilities(!!token)
  const [facilityId, setFacilityIdState] = useState<string | null>(readStored)
  const [consolidatedChosen, setConsolidatedChosen] = useState(readAllChosen)

  const store = useCallback((id: string | null) => {
    setFacilityIdState(id)
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
  }, [])

  const setFacilityId = useCallback(
    (id: string | null) => {
      store(id)
      setConsolidatedChosen(id === null)
      if (id === null) localStorage.setItem(ALL_CHOSEN_KEY, '1')
      else localStorage.removeItem(ALL_CHOSEN_KEY)
    },
    [store],
  )

  // A stored id can point at a facility that was deleted, that belongs to
  // another account after a re-login, or that was deactivated. Sending it
  // would earn a 400 on every request (deleted, or gone from this tenant), and
  // a deactivated one is not offered by the picker any more either, so both
  // are dropped as soon as the real list arrives, back to consolidated.
  //
  // It is dropped too once a single pickable facility is left, even though the
  // id still names a real, active one: the picker hides below two, so the
  // scope would stay active with no control left to clear it, quietly
  // filtering out every record that has no facility assigned.
  useEffect(() => {
    if (loading || facilityId === null) return
    if (!canChooseFacility(facilities, loading)) {
      store(null)
      return
    }
    const stored = facilities.find((f) => f.id === facilityId)
    if (!stored || !stored.is_active) store(null)
  }, [loading, facilities, facilityId, store])

  const value = useMemo<FacilityContextValue>(
    () => ({
      facilityId,
      setFacilityId,
      consolidatedChosen,
      activeFacility: facilities.find((f) => f.id === facilityId) ?? null,
      facilities,
      loading,
    }),
    [facilityId, setFacilityId, consolidatedChosen, facilities, loading],
  )

  return <FacilityContext.Provider value={value}>{children}</FacilityContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useActiveFacility(): FacilityContextValue {
  return useContext(FacilityContext)
}

/**
 * `canChooseFacility` for the pieces that read the context. The picker and the
 * badge that names its result both hide on it, so they appear and disappear
 * together instead of one of them showing up alone.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useFacilityChoice(): boolean {
  const { facilities, loading } = useActiveFacility()
  return canChooseFacility(facilities, loading)
}
