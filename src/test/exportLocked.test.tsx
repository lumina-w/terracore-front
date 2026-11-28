import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ activeFacility: null }),
  useFacilityChoice: () => true,
}))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => ({ plan: 'semilla', sellable_plans: ['semilla'] }),
}))
vi.mock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: true }) }))

import { ModuleActions } from '@/components/molecules/module-actions'
import { computeModuleAccess } from '@/hooks/useModuleAccess'
import { PROFESSIONAL_WAITLIST_URL } from '@/lib/plan'

describe('Exportar CSV on a plan that does not sell it', () => {
  it('Semilla is locked; Profesional is not, and an unknown plan stays closed without a lock', () => {
    const base = { operation_type: 'mixta', tools_enabled: false } as const
    expect(computeModuleAccess({ ...base, plan: 'semilla' }).csvExportLocked).toBe(true)
    expect(computeModuleAccess({ ...base, plan: 'profesional' }).csvExportLocked).toBe(false)
    expect(computeModuleAccess(null).csvExportLocked).toBeUndefined()
  })

  it('shows the button with a lock and opens the waitlist instead of exporting', async () => {
    render(
      <MemoryRouter>
        <ModuleActions exportLocked />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }))
    expect(screen.getByText('Exportar a CSV es parte de Profesional')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Unirme a la lista de espera de Profesional' }),
    ).toHaveAttribute('href', PROFESSIONAL_WAITLIST_URL)
  })

  it('leaves the button out when the plan is not locked and there is no handler', () => {
    render(
      <MemoryRouter>
        <ModuleActions />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull()
  })
})
