import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/auth-context'
import { useModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'
import { OPERATION_BLOCKED_MSG } from '@/lib/operation'

interface OperationRouteProps {
  children: React.ReactNode
  requiredModule: keyof Pick<ModuleAccess, 'animals' | 'crops' | 'healthAnimals'>
}

/**
 * Same shape as PlanRoute, different reason and therefore different way out:
 * these modules are off because of what the tenant produces, so telling them to
 * upgrade the plan would send them to buy something that changes nothing.
 */
export function OperationRoute({ children, requiredModule }: OperationRouteProps) {
  const { token } = useAuth()
  const moduleAccess = useModuleAccess()

  if (!token) return <Navigate to="/ingresar" replace />
  if (!moduleAccess[requiredModule]) {
    return (
      <Navigate
        to="/panel"
        replace
        state={{ planBlockedMsg: OPERATION_BLOCKED_MSG }}
      />
    )
  }
  return <>{children}</>
}
