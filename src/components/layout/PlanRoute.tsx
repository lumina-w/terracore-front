import React from 'react'
import { Navigate } from 'react-router-dom'
import { useModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'
import { LockedFeature } from '@/components/shared/LockedFeature'
import { AppLayout } from '@/components/layout/AppLayout'
import { ProtectedRoute } from '@/components/layout/ProtectedRoute'

export const PLAN_BLOCKED_MSG = 'Módulo no disponible en tu plan.'

interface PlanRouteProps {
  children: React.ReactNode
  requiredModule: keyof Pick<ModuleAccess, 'tools' | 'finance' | 'facilities'>
  /**
   * What a module the next plan sells shows instead of sending the user away: the
   * menu keeps it with a lock (`getVisibleNavGroups`), and this page says what it
   * does and how to get it. Left out, the route redirects to /panel.
   */
  locked?: { title: string; description: string; activeNav: string }
}

/**
 * The plan is judged inside `ProtectedRoute`: the module access is read from the
 * tenant's status, and until the session is confirmed neither the redirect to
 * /panel nor the page itself should happen.
 */
export function PlanRoute({ children, requiredModule, locked }: PlanRouteProps) {
  return (
    <ProtectedRoute>
      <PlanGate requiredModule={requiredModule} locked={locked}>
        {children}
      </PlanGate>
    </ProtectedRoute>
  )
}

function PlanGate({ children, requiredModule, locked }: PlanRouteProps) {
  const moduleAccess = useModuleAccess()

  // The plan is not known yet (first request still out, or a first visit with
  // no connection): do not send the user away on a guess. The menu stays closed
  // to the plan modules until the plan is known, and the backend refuses the
  // module's requests anyway.
  if (moduleAccess.planKnown !== false && !moduleAccess[requiredModule]) {
    if (locked) {
      return (
        <AppLayout activeNav={locked.activeNav}>
          <div className="p-4 md:p-6 lg:p-8">
            <LockedFeature title={locked.title} description={locked.description} />
          </div>
        </AppLayout>
      )
    }
    return <Navigate to="/panel" replace state={{ planBlockedMsg: PLAN_BLOCKED_MSG }} />
  }
  return <>{children}</>
}
