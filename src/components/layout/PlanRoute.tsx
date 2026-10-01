import React from 'react'
import { Navigate } from 'react-router-dom'
import { useModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'
import { ProtectedRoute } from './ProtectedRoute'

export const PLAN_BLOCKED_MSG = 'Módulo no disponible en tu plan. Mejora a Profesional.'

interface PlanRouteProps {
  children: React.ReactNode
  requiredModule: keyof Pick<ModuleAccess, 'tools' | 'finance' | 'facilities'>
}

/**
 * The plan is judged inside `ProtectedRoute`: the module access is read from the
 * tenant's status, and until the session is confirmed neither the redirect to
 * /panel nor the page itself should happen.
 */
export function PlanRoute({ children, requiredModule }: PlanRouteProps) {
  return (
    <ProtectedRoute>
      <PlanGate requiredModule={requiredModule}>{children}</PlanGate>
    </ProtectedRoute>
  )
}

function PlanGate({ children, requiredModule }: PlanRouteProps) {
  const moduleAccess = useModuleAccess()

  // The plan is not known yet (first request still out, or a first visit with
  // no connection): do not send the user away on a guess. The menu stays closed
  // to the plan modules until the plan is known, and the backend refuses the
  // module's requests anyway.
  if (moduleAccess.planKnown !== false && !moduleAccess[requiredModule]) {
    return <Navigate to="/panel" replace state={{ planBlockedMsg: PLAN_BLOCKED_MSG }} />
  }
  return <>{children}</>
}
