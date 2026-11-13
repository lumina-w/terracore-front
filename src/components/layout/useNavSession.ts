import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/context/auth-context'
import { fetchWithAuth } from '@/services/auth'
import { pendingCount } from '@/lib/localData'

/** The `/auth/users/me/` fields both menus show. */
export interface NavMe {
  full_name?: string
  role?: string
  farm_name?: string
  position?: string
  avatar?: string | null
}

/**
 * What the two menus (`SidebarNav` on desktop, `MobileNav` below it) share, so
 * they cannot drift apart: the profile header loaded from the server and kept
 * fresh when it is edited, and the sign-out with its confirmation.
 */
export function useNavSession() {
  const [me, setMe] = useState<NavMe | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const { logout } = useAuth()

  const fetchMe = useCallback(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setMe(data)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetchMe()
    window.addEventListener('tc:profile-updated', fetchMe)
    return () => window.removeEventListener('tc:profile-updated', fetchMe)
  }, [fetchMe])

  async function signOut() {
    // `logout()` of the auth context already does everything: it asks the server
    // to invalidate the refresh token, clears the tokens and the offline data,
    // and resets the session in memory. Calling `logoutUser()` first ran all of
    // that twice.
    try {
      await logout()
    } catch (err) {
      console.error('[TerraCore] could not sign out cleanly:', err)
    } finally {
      window.location.href = '/ingresar'
    }
  }

  /**
   * Signing out wipes this device's offline data, and without a connection the
   * user cannot sign back in. So when there is no connection, or changes are
   * still waiting to sync, ask once before doing it.
   */
  async function requestLogout() {
    let pending: number
    try {
      pending = await pendingCount()
    } catch {
      pending = 0
    }
    if (!navigator.onLine || pending > 0) {
      setConfirmLogout(true)
      return
    }
    await signOut()
  }

  return {
    me,
    confirmLogout,
    cancelLogout: () => setConfirmLogout(false),
    requestLogout,
    signOut,
  }
}

/** Text of the confirmation both menus show before wiping the device. */
export function logoutWarning(): string {
  return navigator.onLine
    ? 'Aún tienes cambios sin sincronizar. Si cierras sesión ahora se perderán en este dispositivo.'
    : 'Estás sin conexión. Si cierras sesión se borran los datos guardados en este dispositivo y no podrás volver a entrar hasta tener internet.'
}
