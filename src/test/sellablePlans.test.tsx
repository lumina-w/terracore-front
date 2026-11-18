import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const status = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => status.value,
}))

import { isPlanSellable, upgradeOffer } from '@/lib/plan'
import { PlanLimitModal } from '@/components/shared/PlanLimitModal'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'

describe('plans that cannot be activated yet', () => {
  beforeEach(() => {
    status.value = { plan: 'semilla', sellable_plans: ['semilla'] }
  })

  it('reads the list the backend sends', () => {
    expect(isPlanSellable('SEMILLA')).toBe(true)
    expect(isPlanSellable('profesional')).toBe(false)
    expect(upgradeOffer('PROFESIONAL')).toBeNull()
  })

  it('keeps the offers with an older backend that sends no list', () => {
    status.value = { plan: 'semilla' }
    expect(upgradeOffer('PROFESIONAL')).toBe('PROFESIONAL')
  })

  it('the plan limit modal does not offer Profesional', () => {
    render(
      <MemoryRouter>
        <PlanLimitModal kind="users" plan="SEMILLA" onClose={() => {}} />
      </MemoryRouter>,
    )
    expect(screen.queryByText(/Profesional/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ver planes/ })).not.toBeInTheDocument()
  })

  it('the trial block modal shows Semilla, the plan the user is on', () => {
    render(<TrialBlockModal onClose={() => {}} />)
    expect(screen.queryByText(/Profesional/)).not.toBeInTheDocument()
  })
})
