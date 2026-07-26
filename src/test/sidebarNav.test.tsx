import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({ token: 'tok', login: vi.fn(), logout: vi.fn(), authReady: true, mustChangePassword: false, clearMustChangePassword: vi.fn() }),
}))

vi.mock('@/services/auth', () => ({
  logoutUser: vi.fn(),
  getAuthHeader: () => ({}),
}))

import { SidebarNav } from '@/components/layout/SidebarNav'
import type { ModuleAccess } from '@/hooks/useModuleAccess'

const ALL_ACCESS: ModuleAccess = {
  animals: true,
  supplies: true,
  healthAnimals: true,
  production: true,
  dashboard: true,
  tools: true,
  finance: true,
  facilities: true,
  csvImport: true,
}

/** SidebarNav reads the role straight off the JWT payload in storage. */
function signInAsAdmin() {
  const payload = btoa(JSON.stringify({ role: 'admin' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
}

describe('SidebarNav facilities gating', () => {
  beforeEach(() => {
    signInAsAdmin()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('hides "Sedes" when the plan does not include facilities', () => {
    render(<SidebarNav moduleAccess={{ ...ALL_ACCESS, facilities: false }} />)

    expect(screen.queryByText('Sedes')).toBeNull()
  })

  it('shows "Sedes" when the plan includes facilities', () => {
    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(screen.getByText('Sedes')).toBeInTheDocument()
    expect(screen.getByText('Sedes').closest('a')).toHaveAttribute('href', '/sedes')
  })

  it('keeps the rest of the Administración group when facilities is off', () => {
    render(<SidebarNav moduleAccess={{ ...ALL_ACCESS, facilities: false }} />)

    expect(screen.getByText('Usuarios')).toBeInTheDocument()
    expect(screen.getByText('Finanzas')).toBeInTheDocument()
    expect(screen.getByText('Suscripción')).toBeInTheDocument()
  })
})
