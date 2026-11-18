import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/context/auth-context'
import { PageLoader } from '@/components/shared/PageLoader'

/**
 * The session gate every private screen goes through: no token sends the user to
 * log in, an unfinished session check waits behind the loader, a temporary
 * password sends them to change it before anything else, and an account with no
 * acceptance of the Términos stored sends them to accept.
 *
 * The password goes first. A temporary password is known to whoever handed it
 * over, so an acceptance given with it would not prove who accepted: the person
 * makes the account theirs, then accepts. Changing it also needs a connection,
 * while the acceptance can be given offline, so nothing is gained by asking for
 * the acceptance first.
 *
 * `PlanRoute` and `OperationRoute` render it themselves, so a guard that decides
 * from the tenant's plan or operation type never decides before the session is
 * known, and never lets a forced password change or the acceptance be skipped by
 * typing the url. `AdminRoute` only checks the role and expects to sit inside
 * this one.
 */
export function ProtectedRoute({
  children,
  inline = false,
}: {
  children: React.ReactNode
  inline?: boolean
}) {
  const { token, authReady, mustChangePassword, termsRequired } = useAuth()
  const location = useLocation()
  if (!token) return <Navigate to="/ingresar" replace />
  if (!authReady) return <PageLoader visible={true} inline={inline} />
  if (mustChangePassword) {
    if (location.pathname !== '/cambiar-clave') return <Navigate to="/cambiar-clave" replace />
    return <>{children}</>
  }
  if (termsRequired && location.pathname !== '/aceptar-terminos') {
    return <Navigate to="/aceptar-terminos" replace />
  }
  return <>{children}</>
}
