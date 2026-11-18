import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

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

// The profile request goes through fetchWithAuth, so an expired access token is
// renewed like everywhere else instead of leaving the footer blank.
const fetchWithAuth = vi.hoisted(() => vi.fn())

vi.mock('@/services/auth', () => ({
  logoutUser: vi.fn(),
  fetchWithAuth,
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
  suppliers: true,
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
    fetchWithAuth.mockResolvedValue({ ok: false })
  })

  afterEach(() => {
    localStorage.clear()
    fetchWithAuth.mockReset()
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
    fetchWithAuth.mockResolvedValue({ ok: false })
  })

  afterEach(() => {
    localStorage.clear()
    fetchWithAuth.mockReset()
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

  it.each(['operator', 'readonly'])(
    'hides "Usuarios" for role %s, the entry the /usuarios route guard backs up',
    (role) => {
      signInAs(role)
      render(<SidebarNav moduleAccess={ALL_ACCESS} />)

      expect(screen.queryByText('Usuarios')).toBeNull()
    },
  )

  it('still shows "Sedes" for an admin', () => {
    signInAsAdmin()
    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(screen.getByText('Sedes')).toBeInTheDocument()
  })
})

describe('SidebarNav operation-type gating', () => {
  beforeEach(() => {
    signInAsAdmin()
    fetchWithAuth.mockResolvedValue({ ok: false })
  })

  afterEach(() => {
    localStorage.clear()
    fetchWithAuth.mockReset()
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

describe('SidebarNav profile request', () => {
  beforeEach(() => {
    signInAsAdmin()
  })

  afterEach(() => {
    localStorage.clear()
    fetchWithAuth.mockReset()
  })

  it('loads the profile through fetchWithAuth, so an expired token is renewed', async () => {
    fetchWithAuth.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({ full_name: 'Ana Pérez', role: 'admin', farm_name: 'La Aurora' }),
    })

    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText('La Aurora')).toBeInTheDocument()
    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/auth/users/me/')
  })

  it('stays silent when the profile request fails, the role still comes from the token', async () => {
    fetchWithAuth.mockRejectedValue(new TypeError('Failed to fetch'))

    render(<SidebarNav moduleAccess={ALL_ACCESS} />)

    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(1))
    expect(screen.getByText('Administrador')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks for the profile again when it is edited', async () => {
    fetchWithAuth.mockResolvedValue({ ok: false })

    render(<SidebarNav moduleAccess={ALL_ACCESS} />)
    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(1))

    window.dispatchEvent(new Event('tc:profile-updated'))

    await waitFor(() => expect(fetchWithAuth).toHaveBeenCalledTimes(2))
  })
})
