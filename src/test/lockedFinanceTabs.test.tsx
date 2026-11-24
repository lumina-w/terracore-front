import type React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const status = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => status.value,
}))
const role = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('@/hooks/useRole', () => ({ useRole: () => role }))

import { PROFESSIONAL_WAITLIST_URL } from '@/lib/plan'
import { LockedFeature } from '@/components/shared/LockedFeature'
import { UpgradeAction } from '@/components/shared/UpgradeAction'
import { lockedFinanceTabs, resolveActiveTab, visibleFinanceTabs } from '@/features/finance/tabs'

describe('Finanzas tabs above the plan', () => {
  it('Semilla keeps Compras, Proveedores, Rentabilidad and Pérdidas as locked tabs', () => {
    expect(lockedFinanceTabs('semilla').map((t) => t.key)).toEqual([
      'compras',
      'proveedores',
      'rentabilidad',
      'perdidas',
    ])
    expect(visibleFinanceTabs('semilla').map((t) => t.key)).not.toContain('perdidas')
    // The plan's own content never renders for a locked tab.
    expect(resolveActiveTab('semilla', 'compras')).toBe('resumen')
  })

  it('Profesional has every tab, Pérdidas included, and none locked', () => {
    expect(lockedFinanceTabs('profesional')).toEqual([])
    expect(visibleFinanceTabs('profesional').map((t) => t.key)).toContain('perdidas')
  })
})

describe('the way up from a locked feature', () => {
  beforeEach(() => {
    status.value = { plan: 'semilla', sellable_plans: ['semilla'] }
    role.isAdmin = true
  })

  it('sends to the Profesional waitlist while Profesional is not for sale, with no trial', () => {
    render(
      <MemoryRouter>
        <UpgradeAction plan="profesional" />
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: 'Unirme a la lista de espera de Profesional' })
    expect(link).toHaveAttribute('href', PROFESSIONAL_WAITLIST_URL)
    expect(screen.queryByText(/prueba|probar/i)).not.toBeInTheDocument()
  })

  it('points at the plan once it is for sale', () => {
    status.value = { plan: 'semilla', sellable_plans: ['semilla', 'profesional'] }
    render(
      <MemoryRouter>
        <UpgradeAction plan="profesional" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Ver plan Profesional' })).toBeInTheDocument()
  })

  it('tells a non-admin to ask, without the button', () => {
    role.isAdmin = false
    render(
      <MemoryRouter>
        <LockedFeature title="Compras es parte de Profesional" description="Registra compras." />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Pídele al administrador/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows the line built from the tenant data', () => {
    render(
      <MemoryRouter>
        <LockedFeature
          title="Rentabilidad es parte de Profesional"
          description="Mira cuánto ganó cada lote."
          teaser="Tienes 3 lotes: con Profesional ves cuáles te dejan ganancia."
        />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Tienes 3 lotes/)).toBeInTheDocument()
  })
})

vi.mock('@/components/layout/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
const access = vi.hoisted(() => ({
  value: { tools: false, planKnown: true } as Record<string, unknown>,
}))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => access.value }))

describe('a locked module route', () => {
  it('shows what the module does instead of sending the user away', async () => {
    const { PlanRoute } = await import('@/components/layout/PlanRoute')
    status.value = { plan: 'semilla', sellable_plans: ['semilla'] }
    render(
      <MemoryRouter>
        <PlanRoute
          requiredModule="tools"
          locked={{
            title: 'Herramientas es parte de Profesional',
            description: 'Equipos.',
            activeNav: 'herramientas',
          }}
        >
          <div>herramientas content</div>
        </PlanRoute>
      </MemoryRouter>,
    )
    expect(screen.getByText('Herramientas es parte de Profesional')).toBeInTheDocument()
    expect(screen.queryByText('herramientas content')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /lista de espera de Profesional/ })).toBeInTheDocument()
  })
})
