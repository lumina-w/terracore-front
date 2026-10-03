import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

import { useRole } from '@/hooks/useRole'

function setToken(role: string) {
  const payload = btoa(JSON.stringify({ role, user_id: 7, username: 'ana@terracore.co' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
}

describe('useRole', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  // The plan side of export is `csvExport` in useModuleAccess; this hook only
  // answers for the role.
  it('canExport: admin and operator', () => {
    setToken('admin')
    expect(renderHook(() => useRole()).result.current.canExport).toBe(true)
    setToken('operator')
    expect(renderHook(() => useRole()).result.current.canExport).toBe(true)
  })

  it('canExport: false for readonly', () => {
    setToken('readonly')
    expect(renderHook(() => useRole()).result.current.canExport).toBe(false)
  })

  it('canExport: false without a token', () => {
    expect(renderHook(() => useRole()).result.current.canExport).toBe(false)
  })

  it('role flags stay driven by the token', () => {
    setToken('operator')
    const { result } = renderHook(() => useRole())
    expect(result.current.role).toBe('operator')
    expect(result.current.canWrite).toBe(true)
    expect(result.current.canDelete).toBe(false)
    expect(result.current.isAdmin).toBe(false)
    expect(result.current.currentUserName).toBe('ana')
    expect(result.current.currentUserId).toBe('7')
  })
})
