import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: 'tok',
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))

vi.mock('@/services/auth', () => ({
  logoutUser: vi.fn(),
  getAuthHeader: () => ({}),
}))

import { SidebarNav } from '@/components/layout/SidebarNav'
import type { ModuleAccess } from '@/hooks/useModuleAccess'

const ALL_ACCESS: ModuleAccess = {
  animals: true,
  crops: true,
  supplies: true,
  healthAnimals: true,
  production: true,
  dashboard: true,
  tools: true,
  finance: true,
  facilities: true,
  csvImport: true,
  csvExport: true,
}

/** SidebarNav reads the role straight off the JWT payload in storage. */
function signInAs(role: string) {
  const payload = btoa(JSON.stringify({ role }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
}

const signInAsAdmin = () => signInAs('admin')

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

describe('SidebarNav facilities role gating', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it.each(['operator', 'readonly'])(
    'hides "Sedes" for role %s even on a plan that includes it',
    (role) => {
      signInAs(role)
      render(<SidebarNav moduleAccess={ALL_ACCESS} />)

      expect(screen.queryByText('Sedes')).toBeNull()
    },
  )

  it('hides the whole Administración group for a non-admin', () => {
    signInAs('operator')
    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(screen.queryByText('Administración')).toBeNull()
  })

  it('still shows "Sedes" for an admin', () => {
    signInAsAdmin()
    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(screen.getByText('Sedes')).toBeInTheDocument()
  })
})

describe('SidebarNav operation-type gating', () => {
  beforeEach(() => {
    signInAsAdmin()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('a mixta tenant sees Animales, Salud Animal and Cultivos', () => {
    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(screen.getByText('Animales')).toBeInTheDocument()
    expect(screen.getByText('Salud Animal')).toBeInTheDocument()
    expect(screen.getByText('Cultivos')).toBeInTheDocument()
  })

  it('a ganadera tenant does not see Cultivos', () => {
    render(<SidebarNav moduleAccess={{ ...ALL_ACCESS, crops: false }} />)

    expect(screen.queryByText('Cultivos')).toBeNull()
    expect(screen.getByText('Animales')).toBeInTheDocument()
  })

  it('an agricola tenant loses Animales and Salud Animal together', () => {
    render(<SidebarNav moduleAccess={{ ...ALL_ACCESS, animals: false, healthAnimals: false }} />)

    expect(screen.queryByText('Animales')).toBeNull()
    expect(screen.queryByText('Salud Animal')).toBeNull()
    expect(screen.getByText('Cultivos')).toBeInTheDocument()
  })
})
