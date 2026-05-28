function getRoleFromToken(): 'admin' | 'operator' | 'readonly' {
  try {
    const token = localStorage.getItem('tc_access')
             ?? sessionStorage.getItem('tc_access')
    if (!token) return 'readonly'
    const payload = JSON.parse(atob(token.split('.')[1]))
    const role = payload.role
    if (role === 'admin' || role === 'operator' || role === 'readonly') return role
    return 'readonly'
  } catch {
    return 'readonly'
  }
}

export function useRole() {
  const role = getRoleFromToken()
  return {
    role,
    isAdmin:   role === 'admin',
    canWrite:  role === 'admin' || role === 'operator',
    canDelete: role === 'admin',
    canExport: role !== 'readonly',
    canImport: role === 'admin',
  }
}
