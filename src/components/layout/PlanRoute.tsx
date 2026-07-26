import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/context/auth-context'
import { useModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'

export const PLAN_BLOCKED_MSG = 'Módulo no disponible en tu plan. Mejora a Profesional.'

interface PlanRouteProps {
  children: React.ReactNode
  requiredModule: keyof Pick<ModuleAccess, 'tools' | 'finance' | 'facilities'>
}

export function PlanRoute({ children, requiredModule }: PlanRouteProps) {
  const { token } = useAuth()
  const moduleAccess = useModuleAccess()

  if (!token) return <Navigate to="/ingresar" replace />
  if (!moduleAccess[requiredModule]) {
    return (
      <Navigate
        to="/panel"
        replace
        state={{ planBlockedMsg: PLAN_BLOCKED_MSG }}
      />
    )
  }
  return <>{children}</>
}
