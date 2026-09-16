import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import React from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

vi.mock('@/context/auth-context', () => ({
  useAuth: vi.fn(),
}))

vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: vi.fn(),
}))

import { useAuth } from '@/context/auth-context'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { ModuleAccess } from '@/hooks/useModuleAccess'
import { PlanRoute, PLAN_BLOCKED_MSG } from '@/components/layout/PlanRoute'
import { PlanBlockedToast } from '@/components/shared/PlanBlockedToast'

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

function LocationCapture({
  onCapture,
}: {
  onCapture: (loc: ReturnType<typeof useLocation>) => void
}) {
  const loc = useLocation()
  React.useEffect(() => {
    onCapture(loc)
  })
  return <div>dashboard</div>
}

// ── PlanRoute ─────────────────────────────────────────────────────────────────

describe('PlanRoute', () => {
  it('test_blocked_route_redirect: redirects /herramientas → /dashboard with SEMILLA', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, tools: false })

    let captured: ReturnType<typeof useLocation> | null = null
    render(
      <MemoryRouter initialEntries={['/herramientas']}>
        <Routes>
          <Route
            path="/herramientas"
            element={
              <PlanRoute requiredModule="tools">
                <div>herramientas content</div>
              </PlanRoute>
            }
          />
          <Route
            path="/panel"
            element={
              <LocationCapture
                onCapture={(loc) => {
                  captured = loc
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(screen.queryByText('herramientas content')).toBeNull()
    expect(
      (captured as unknown as { state?: { planBlockedMsg?: string } })?.state?.planBlockedMsg,
    ).toBe(PLAN_BLOCKED_MSG)
  })

  it('test_blocked_route_redirect: redirects /finanzas → /dashboard when finance=false', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, finance: false })

    let captured: ReturnType<typeof useLocation> | null = null
    render(
      <MemoryRouter initialEntries={['/finanzas']}>
        <Routes>
          <Route
            path="/finanzas"
            element={
              <PlanRoute requiredModule="finance">
                <div>finance content</div>
              </PlanRoute>
            }
          />
          <Route
            path="/panel"
            element={
              <LocationCapture
                onCapture={(loc) => {
                  captured = loc
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(
      (captured as unknown as { state?: { planBlockedMsg?: string } })?.state?.planBlockedMsg,
    ).toBe(PLAN_BLOCKED_MSG)
  })

  it('test_blocked_route_redirect: redirects /sedes → /panel when facilities=false', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, facilities: false })

    let captured: ReturnType<typeof useLocation> | null = null
    render(
      <MemoryRouter initialEntries={['/sedes']}>
        <Routes>
          <Route
            path="/sedes"
            element={
              <PlanRoute requiredModule="facilities">
                <div>facilities content</div>
              </PlanRoute>
            }
          />
          <Route
            path="/panel"
            element={
              <LocationCapture
                onCapture={(loc) => {
                  captured = loc
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(screen.queryByText('facilities content')).toBeNull()
    expect(
      (captured as unknown as { state?: { planBlockedMsg?: string } })?.state?.planBlockedMsg,
    ).toBe(PLAN_BLOCKED_MSG)
  })

  it('test_blocked_route_redirect: redirects /sedes/permisos → /panel when facilities=false', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, facilities: false })

    render(
      <MemoryRouter initialEntries={['/sedes/permisos']}>
        <Routes>
          <Route
            path="/sedes/permisos"
            element={
              <PlanRoute requiredModule="facilities">
                <div>permissions content</div>
              </PlanRoute>
            }
          />
          <Route path="/panel" element={<div>dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(screen.queryByText('permissions content')).toBeNull()
  })

  it('renders /sedes for a plan that includes facilities', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, facilities: true })

    render(
      <MemoryRouter initialEntries={['/sedes']}>
        <Routes>
          <Route
            path="/sedes"
            element={
              <PlanRoute requiredModule="facilities">
                <div>facilities content</div>
              </PlanRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('facilities content')).toBeInTheDocument()
  })

  it('renders children when module access granted', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: 'tok',
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue({ ...ALL_ACCESS, tools: true })

    render(
      <MemoryRouter initialEntries={['/herramientas']}>
        <Routes>
          <Route
            path="/herramientas"
            element={
              <PlanRoute requiredModule="tools">
                <div>herramientas content</div>
              </PlanRoute>
            }
          />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('herramientas content')).toBeInTheDocument()
  })

  it('redirects to /login when no token', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: null,
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
    })
    vi.mocked(useModuleAccess).mockReturnValue(ALL_ACCESS)

    render(
      <MemoryRouter initialEntries={['/herramientas']}>
        <Routes>
          <Route
            path="/herramientas"
            element={
              <PlanRoute requiredModule="tools">
                <div>protected</div>
              </PlanRoute>
            }
          />
          <Route path="/ingresar" element={<div>login page</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('login page')).toBeInTheDocument()
  })
})

// ── PlanBlockedToast ──────────────────────────────────────────────────────────

describe('PlanBlockedToast', () => {
  it('test_blocked_route_toast: shows message when planBlockedMsg in router state', () => {
    render(
      <MemoryRouter
        initialEntries={[{ pathname: '/panel', state: { planBlockedMsg: PLAN_BLOCKED_MSG } }]}
      >
        <Routes>
          <Route path="/panel" element={<PlanBlockedToast />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(PLAN_BLOCKED_MSG)).toBeInTheDocument()
  })

  it('renders nothing when no planBlockedMsg in state', () => {
    render(
      <MemoryRouter initialEntries={['/panel']}>
        <Routes>
          <Route path="/panel" element={<PlanBlockedToast />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.queryByRole('alert')).toBeNull()
  })
})
