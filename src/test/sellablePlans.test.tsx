import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const status = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => status.value,
}))

import {
  PROFESSIONAL_WAITLIST_URL,
  isPlanSellable,
  isPlanWaitlisted,
  upgradeOffer,
} from '@/lib/plan'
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
    expect(isPlanWaitlisted('profesional')).toBe(true)
  })

  it('keeps the offers with an older backend that sends no list', () => {
    status.value = { plan: 'semilla' }
    expect(upgradeOffer('PROFESIONAL')).toBe('PROFESIONAL')
  })

  it('the plan limit modal puts Profesional on the waitlist', () => {
    render(
      <MemoryRouter>
        <PlanLimitModal kind="users" plan="SEMILLA" onClose={() => {}} />
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: /lista de espera/i })
    expect(link).toHaveAttribute('href', PROFESSIONAL_WAITLIST_URL)
  })

  it('the trial block modal shows Semilla, the plan the user is on', () => {
    render(<TrialBlockModal onClose={() => {}} />)
    expect(screen.queryByText(/Profesional/)).not.toBeInTheDocument()
  })
})
