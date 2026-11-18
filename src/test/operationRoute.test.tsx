import { describe, it, expect, vi, beforeEach } from 'vitest'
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
import { OperationRoute } from '@/components/layout/OperationRoute'
import { OPERATION_BLOCKED_MSG } from '@/lib/operation'
import { PLAN_BLOCKED_MSG } from '@/components/layout/PlanRoute'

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

function renderAt(
  path: string,
  requiredModule: 'animals' | 'crops' | 'healthAnimals',
  access: ModuleAccess,
) {
  vi.mocked(useModuleAccess).mockReturnValue(access)
  let captured: ReturnType<typeof useLocation> | null = null
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={path}
          element={
            <OperationRoute requiredModule={requiredModule}>
              <div>contenido</div>
            </OperationRoute>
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
        <Route path="/ingresar" element={<div>login</div>} />
      </Routes>
    </MemoryRouter>,
  )
  return () => captured as unknown as { state?: { planBlockedMsg?: string } } | null
}

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue({
    token: 'tok',
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
    termsRequired: false,
    clearTermsRequired: vi.fn(),
  })
})

describe('OperationRoute', () => {
  it('an agricola tenant cannot reach /animales by typing the url', () => {
    const captured = renderAt('/animales', 'animals', { ...ALL_ACCESS, animals: false })

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(screen.queryByText('contenido')).toBeNull()
    expect(captured()?.state?.planBlockedMsg).toBe(OPERATION_BLOCKED_MSG)
  })

  it('an agricola tenant cannot reach /salud-animal either', () => {
    renderAt('/salud-animal', 'healthAnimals', { ...ALL_ACCESS, healthAnimals: false })

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(screen.queryByText('contenido')).toBeNull()
  })

  it('a ganadera tenant cannot reach /cultivos by typing the url', () => {
    const captured = renderAt('/cultivos', 'crops', { ...ALL_ACCESS, crops: false })

    expect(screen.getByText('dashboard')).toBeInTheDocument()
    expect(captured()?.state?.planBlockedMsg).toBe(OPERATION_BLOCKED_MSG)
  })

  it('a mixta tenant reaches both', () => {
    renderAt('/cultivos', 'crops', ALL_ACCESS)
    expect(screen.getByText('contenido')).toBeInTheDocument()
  })

  it('sends the user to log in before deciding anything about modules', () => {
    vi.mocked(useAuth).mockReturnValue({
      token: null,
      login: vi.fn(),
      logout: vi.fn(),
      authReady: true,
      mustChangePassword: false,
      clearMustChangePassword: vi.fn(),
      termsRequired: false,
      clearTermsRequired: vi.fn(),
    })
    renderAt('/cultivos', 'crops', { ...ALL_ACCESS, crops: false })
    expect(screen.getByText('login')).toBeInTheDocument()
  })

  it('does not tell the user to upgrade, since no plan unlocks this', () => {
    // The whole reason this guard exists next to PlanRoute: the way out is
    // changing the operation type, not buying a bigger plan.
    const captured = renderAt('/cultivos', 'crops', { ...ALL_ACCESS, crops: false })

    expect(captured()?.state?.planBlockedMsg).not.toBe(PLAN_BLOCKED_MSG)
    expect(captured()?.state?.planBlockedMsg).toMatch(/tipo de operación/i)
  })
})
