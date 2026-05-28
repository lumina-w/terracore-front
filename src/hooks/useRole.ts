function decodeToken(): { role: 'admin' | 'operator' | 'readonly'; username: string | null } {
  try {
    const token = localStorage.getItem('tc_access')
             ?? sessionStorage.getItem('tc_access')
    if (!token) return { role: 'readonly', username: null }
    const payload = JSON.parse(atob(token.split('.')[1]))
    const role = payload.role
    const validRole: 'admin' | 'operator' | 'readonly' =
      (role === 'admin' || role === 'operator' || role === 'readonly') ? role : 'readonly'
    const raw: string | null = payload.username ?? null
    const username = raw
      ? (raw.includes('@') ? raw.split('@')[0] : raw)
      : null
    return { role: validRole, username }
  } catch {
    return { role: 'readonly', username: null }
  }
}

export function useRole() {
  const { role, username: currentUserName } = decodeToken()
  return {
    role,
    currentUserName,
    isAdmin:   role === 'admin',
    canWrite:  role === 'admin' || role === 'operator',
    canDelete: role === 'admin',
    canExport: role !== 'readonly',
    canImport: role === 'admin',
  }
}
