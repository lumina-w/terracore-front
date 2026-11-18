import { useCallback, useEffect, useMemo, useState } from 'react'
import { useActiveFacility } from '@/context/facility-context'
import { useRole } from '@/hooks/useRole'
import { getUsuarios } from '@/features/usuarios/usuariosService'
import { writableFacilities } from '@/lib/facilityGuard'
import {
  ONBOARDING_STEPS,
  profileComplete,
  type OnboardingMe,
  type OnboardingProgress,
} from '@/lib/onboarding'
import { fetchWithAuth } from '@/services/auth'

/**
 * Tracks mandatory first-run setup (profile + facility) and optional team
 * size for administrators, refreshing on profile or team changes.
 */
export function useOnboardingProgress() {
  const { isAdmin } = useRole()
  const { facilities, loading: facilitiesLoading } = useActiveFacility()
  const [me, setMe] = useState<OnboardingMe | null | undefined>(undefined)
  const [teamSize, setTeamSize] = useState<number | null | undefined>(undefined)

  const load = useCallback(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data))
      .catch(() => setMe(null))
    getUsuarios()
      .then((rows) => setTeamSize(rows.length))
      .catch(() => setTeamSize(null))
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    load()
    window.addEventListener('tc:profile-updated', load)
    window.addEventListener('tc:team-updated', load)
    return () => {
      window.removeEventListener('tc:profile-updated', load)
      window.removeEventListener('tc:team-updated', load)
    }
  }, [isAdmin, load])

  const progress = useMemo<OnboardingProgress | null>(() => {
    if (me === undefined || facilitiesLoading) return null
    return {
      profile: profileComplete(me),
      // The admin is one of the users: a team of one still has to add people.
      users: (teamSize ?? 0) > 1,
      facility: writableFacilities(facilities).length > 0,
    }
  }, [me, teamSize, facilities, facilitiesLoading])

  const requiredPending = useMemo(
    () => (progress ? ONBOARDING_STEPS.filter((s) => s.required && !progress[s.key]) : []),
    [progress],
  )

  const requiredComplete = !isAdmin || (progress !== null && requiredPending.length === 0)

  return {
    isAdmin,
    progress,
    requiredPending,
    requiredComplete,
    teamLoaded: typeof teamSize === 'number',
  }
}
