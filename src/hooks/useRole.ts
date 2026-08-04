import { isProfessionalOrEnterprise } from '@/lib/plan'
import { useTenantStatus } from './useTenantStatus'

function decodeToken(): { role: 'admin' | 'operator' | 'readonly'; username: string | null; userId: string | null } {
  try {
    const token = localStorage.getItem('tc_access')
             ?? sessionStorage.getItem('tc_access')
    if (!token) return { role: 'readonly', username: null, userId: null }
    const payload = JSON.parse(atob(token.split('.')[1]))
    const role = payload.role
    const validRole: 'admin' | 'operator' | 'readonly' =
      (role === 'admin' || role === 'operator' || role === 'readonly') ? role : 'readonly'
    const rawId = payload.user_id ?? null
    const userId = rawId != null ? String(rawId) : null
    // JWT may use `username`, `email`, or `user_email` depending on backend config
    const raw: string | null = payload.username ?? payload.email ?? payload.user_email ?? null
    const username = raw
      ? (raw.includes('@') ? raw.split('@')[0] : raw)
      : null
    return { role: validRole, username, userId }
  } catch {
    return { role: 'readonly', username: null, userId: null }
  }
}

export function useRole() {
  const { role, username: currentUserName, userId: currentUserId } = decodeToken()
  const status = useTenantStatus()
  // Exports are gated by plan on the backend (IsProfessionalOrEnterprise on
  // ExportRequest/Check/Consume), so the role alone is not enough: a Semilla
  // user used to see the button and get a 403. The trial is not part of the
  // check: what the tenant is trying is what it may export. While the status is
  // unknown we stay optimistic, same as useModuleAccess.
  const planAllowsExport = status === null || isProfessionalOrEnterprise(status.plan)

  // Which of the two rules closed the door, so the UI can tell "ask your admin"
  // apart from "upgrade your plan". The role wins when both apply: no upgrade
  // gives a Colaborador the export button.
  const exportBlockedBy: 'role' | 'plan' | null =
    role === 'readonly' ? 'role'
    : !planAllowsExport ? 'plan'
    : null

  return {
    role,
    currentUserName,
    currentUserId,
    isAdmin:   role === 'admin',
    canWrite:  role === 'admin' || role === 'operator',
    canDelete: role === 'admin',
    canExport: exportBlockedBy === null,
    exportBlockedBy,
    canImport: role === 'admin',
  }
}
