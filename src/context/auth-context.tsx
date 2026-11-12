import React, { createContext, useContext, useEffect, useState } from 'react'
import {
  fetchWithAuth,
  getStoredToken,
  logoutUser,
  refreshSessionIfDue,
  saveTokens,
} from '@/services/auth'
import { requestPersistentStorage } from '@/lib/persistStorage'

interface AuthContextValue {
  token: string | null
  authReady: boolean
  mustChangePassword: boolean
  login: (access: string, refresh: string, mustChangePw?: boolean) => void
  logout: () => Promise<void>
  clearMustChangePassword: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getStoredToken)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [authReady, setAuthReady] = useState<boolean>(() => !getStoredToken())

  useEffect(() => {
    if (!token) {
      setMustChangePassword(false)
      setAuthReady(true)
      return
    }
    setAuthReady(false)
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.must_change_password) setMustChangePassword(true)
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

  function login(access: string, refresh: string, mustChangePw?: boolean) {
    saveTokens(access, refresh)
    if (mustChangePw) setMustChangePassword(true)
    setAuthReady(false)
    setToken(access)
  }

  async function logout() {
    await logoutUser()
    setToken(null)
    setMustChangePassword(false)
  }

  function clearMustChangePassword() {
    setMustChangePassword(false)
  }

  return (
    <AuthContext.Provider
      value={{ token, authReady, mustChangePassword, login, logout, clearMustChangePassword }}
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
