import React from 'react'
import { Navigate } from 'react-router-dom'
import { useModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'
import { OPERATION_BLOCKED_MSG } from '@/lib/operation'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'

interface OperationRouteProps {
  children: React.ReactNode
  requiredModule: keyof Pick<ModuleAccess, 'animals' | 'crops' | 'healthAnimals'>
}

/**
 * Same shape as PlanRoute, different reason and therefore different way out:
 * these modules are off because of what the tenant produces, so telling them to
 * upgrade the plan would send them to buy something that changes nothing.
 * Like PlanRoute, it judges inside `ProtectedRoute`.
 */
export function OperationRoute({ children, requiredModule }: OperationRouteProps) {
  return (
    <ProtectedRoute>
      <OperationGate requiredModule={requiredModule}>{children}</OperationGate>
    </ProtectedRoute>
  )
}

function OperationGate({ children, requiredModule }: OperationRouteProps) {
  const moduleAccess = useModuleAccess()

  if (!moduleAccess[requiredModule]) {
    return <Navigate to="/panel" replace state={{ planBlockedMsg: OPERATION_BLOCKED_MSG }} />
  }
  return <>{children}</>
}
