import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '@/context/auth-context'
import { fetchWithAuth } from '@/services/auth'
import { pendingCount } from '@/lib/localData'
import { canSealSession } from '@/lib/offlineVault'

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
  // A password session can sign out keeping this device's data (`lib/offlineVault.ts`);
  // the confirmation then offers wiping it instead, with the changes that would be lost.
  const [keepable, setKeepable] = useState(false)
  const [pending, setPending] = useState(0)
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

  async function signOut(options?: { wipe?: boolean }) {
    // `logout()` of the auth context already does everything: it seals a password
    // session, or asks the server to invalidate the refresh token and clears the offline data,
    // and resets the session in memory. Calling `logoutUser()` first ran all of
    // that twice.
    try {
      await logout(options)
    } catch (err) {
      console.error('[TerraCore] could not sign out cleanly:', err)
    } finally {
      window.location.href = '/ingresar'
    }
  }

  /**
   * A password session always asks: "Cerrar sesión" keeps the data to sign back in
   * offline, "Cerrar y borrar este dispositivo" wipes it (a shared device). Signing out of
   * a Google session wipes this device's offline data, and without a connection the user
   * cannot sign back in, so it asks only when there is no connection or changes still wait.
   */
  async function requestLogout() {
    let waiting: number
    try {
      waiting = await pendingCount()
    } catch {
      waiting = 0
    }
    setPending(waiting)
    const canKeep = canSealSession()
    setKeepable(canKeep)
    if (canKeep || !navigator.onLine || waiting > 0) {
      setConfirmLogout(true)
      return
    }
    await signOut()
  }

  return {
    me,
    confirmLogout,
    keepable,
    pending,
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
