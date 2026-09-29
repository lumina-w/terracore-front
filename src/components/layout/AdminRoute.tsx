import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/auth-context'
import { useRole } from '@/hooks/useRole'

export const ADMIN_ONLY_MSG = 'Esta sección es solo para administradores.'

/**
 * Same shape as PlanRoute and OperationRoute, for the third reason a screen can
 * be off: the role. The sidebar already hides these entries from anyone who is
 * not an admin and the backend trims what a non-admin could read, so this only
 * stops the address bar from opening a screen the menu never offered.
 *
 * It checks the role and nothing else: wrap it in `ProtectedRoute`, which is
 * what waits for the session and sends a forced password change to its screen.
 */
export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  const { isAdmin } = useRole()

  if (!token) return <Navigate to="/ingresar" replace />
  if (!isAdmin) {
    return <Navigate to="/panel" replace state={{ planBlockedMsg: ADMIN_ONLY_MSG }} />
  }
  return <>{children}</>
}
