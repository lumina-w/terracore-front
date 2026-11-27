import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  fetchWithAuth,
  getStoredToken,
  logoutUser,
  refreshSessionIfDue,
  saveTokens,
} from '@/services/auth'
import { requestPersistentStorage } from '@/lib/persistStorage'
import { acceptanceQueued, meRequiresTerms } from '@/lib/terms'

interface AuthContextValue {
  token: string | null
  authReady: boolean
  mustChangePassword: boolean
  /** The account has no acceptance of the Términos stored: `ProtectedRoute` asks for it. */
  termsRequired: boolean
  login: (access: string, refresh?: string, mustChangePw?: boolean) => void
  logout: (options?: { wipe?: boolean }) => Promise<void>
  clearMustChangePassword: () => void
  clearTermsRequired: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [termsRequired, setTermsRequired] = useState(false)
  const [authReady, setAuthReady] = useState<boolean>(() => !getStoredToken())

  useEffect(() => {
    if (!token) {
      setMustChangePassword(false)
      setTermsRequired(false)
      setAuthReady(true)
      return
    }
    setAuthReady(false)
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (data?.must_change_password) setMustChangePassword(true)
        // Only an explicit `true` asks: a `/me` without the field (older backend, or saved
        // before the field existed) never does. An acceptance made offline that still waits
        // in the queue counts as given, though the server does not know it yet.
        const missing = meRequiresTerms(data) && !(await acceptanceQueued().catch(() => false))
        setTermsRequired(missing)
      })
      .catch(() => {})
      .finally(() => setAuthReady(true))
  }, [token])

  // With a session the device starts holding offline data and unsynced changes: ask the
  // browser not to evict them. Never without one, since some browsers show a prompt.
  useEffect(() => {
    if (token) requestPersistentStorage()
  }, [token])

  // The session renews itself in the background: when the app opens, when the connection
  // returns and when the app comes back to the foreground. Nothing here ever signs the user out
  // for lack of internet; only a refresh the server refuses does (see `refreshSessionIfDue`).
  useEffect(() => {
    if (!token) return
    const renew = () => void refreshSessionIfDue()
    const onVisible = () => {
      if (document.visibilityState === 'visible') renew()
    }
    renew()
    window.addEventListener('online', renew)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', renew)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [token])

  function login(access: string, refresh?: string, mustChangePw?: boolean) {
    saveTokens(access, refresh)
    if (mustChangePw) setMustChangePassword(true)
    setAuthReady(false)
    setToken(access)
  }

  async function logout(options?: { wipe?: boolean }) {
    await logoutUser(options)
    setToken(null)
    setMustChangePassword(false)
    setTermsRequired(false)
  }

  function clearMustChangePassword() {
    setMustChangePassword(false)
  }

  function clearTermsRequired() {
    setTermsRequired(false)
  }

  return (
    <AuthContext.Provider
      value={{
        token,
        authReady,
        mustChangePassword,
        termsRequired,
        login,
        logout,
        clearMustChangePassword,
        clearTermsRequired,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
