import { useTenantStatus } from './useTenantStatus'

const EXPORT_PLANS = ['PROFESIONAL', 'ENTERPRISE']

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
  // user used to see the button and get a 403. While the status is unknown we
  // stay optimistic, same as useModuleAccess.
  const planAllowsExport =
    status === null ||
    (EXPORT_PLANS.includes(status.plan.toUpperCase()) && !status.is_trial)

  return {
    role,
    currentUserName,
    currentUserId,
    isAdmin:   role === 'admin',
    canWrite:  role === 'admin' || role === 'operator',
    canDelete: role === 'admin',
    canExport: role !== 'readonly' && planAllowsExport,
    canImport: role === 'admin',
  }
}
