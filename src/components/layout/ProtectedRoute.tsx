import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/auth-context'
import { PageLoader } from '@/components/shared/PageLoader'

/**
 * The session gate every private screen goes through: no token sends the user to
 * log in, an unfinished session check waits behind the loader, and a temporary
 * password sends them to change it before anything else.
 *
 * `PlanRoute` and `OperationRoute` render it themselves, so a guard that decides
 * from the tenant's plan or operation type never decides before the session is
 * known, and never lets a forced password change be skipped by typing the url.
 * `AdminRoute` only checks the role and expects to sit inside this one.
 */
export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, authReady, mustChangePassword } = useAuth()
  const location = useLocation()
  if (!token) return <Navigate to="/ingresar" replace />
  if (!authReady) return <PageLoader visible={true} />
  if (mustChangePassword && location.pathname !== '/cambiar-clave') {
    return <Navigate to="/cambiar-clave" replace />
  }
  return <>{children}</>
}
