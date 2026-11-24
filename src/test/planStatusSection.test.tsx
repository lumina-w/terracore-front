import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
vi.mock('@/features/billing/billingService', () => ({ saveReferralCode: vi.fn() }))
const statusCache = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => statusCache.value,
}))

import { PlanStatusSection } from '@/components/billing/PlanStatusSection'
import { ReferralCodeSection } from '@/components/billing/ReferralCodeSection'
import { planTerm, suggestedPlan } from '@/features/billing/planDetails'
import { useRole } from '@/hooks/useRole'
import type { BillingStatus } from '@/hooks/useBilling'
import { PROFESSIONAL_WAITLIST_URL } from '@/lib/plan'

const ACTIVE: BillingStatus = {
  plan: 'semilla',
  operation_type: 'mixta',
  billing_status: 'active',
  is_trial: false,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: null,
  has_payment_method: true,
  last_four: '4242',
  card_brand: 'VISA',
  recent_payments: [],
  next_billing_date: '2026-12-20',
  active: true,
  cancellation_requested_at: null,
  cancellation_effective_at: null,
  referral_code: null,
  referral_editable: false,
}

const asAdmin = (isAdmin: boolean) =>
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    isAdmin,
  } as ReturnType<typeof useRole>)

beforeEach(() => {
  vi.clearAllMocks()
  statusCache.value = null
  asAdmin(true)
})

describe('PlanStatusSection', () => {
  it('lists what the plan includes, grouped', () => {
    render(<PlanStatusSection status={ACTIVE} />)
    expect(screen.getByText(/tu plan semilla incluye/i)).toBeInTheDocument()
    expect(screen.getByText('Equipo y sedes')).toBeInTheDocument()
    expect(screen.getByText('Hasta 5 usuarios')).toBeInTheDocument()
    expect(screen.getByText('Salud animal')).toBeInTheDocument()
  })

  it('shows the renewal date of an active subscription', () => {
    render(<PlanStatusSection status={ACTIVE} />)
    expect(screen.getByText(/se renueva el/i)).toHaveTextContent('20 de diciembre de 2026')
  })

  it('shows the end date instead of a renewal once a cancellation is scheduled', () => {
    render(<PlanStatusSection status={{ ...ACTIVE, cancellation_effective_at: '2027-01-15' }} />)
    expect(screen.queryByText(/se renueva el/i)).toBeNull()
    expect(screen.getByText(/tu suscripción termina el/i)).toHaveTextContent('15 de enero de 2027')
  })

  it('shows the trial end date and days left', () => {
    render(
      <PlanStatusSection
        status={{
          ...ACTIVE,
          billing_status: 'trial',
          is_trial: true,
          trial_ends_at: '2026-11-26',
          days_remaining: 14,
          next_billing_date: null,
        }}
      />,
    )
    expect(screen.getByText(/prueba gratuita hasta el/i)).toHaveTextContent('quedan 14 días')
    expect(screen.getByText(/qué cambia cuando termina tu prueba/i)).toBeInTheDocument()
  })

  it('says the trial has no end date instead of printing a dash', () => {
    render(
      <PlanStatusSection
        status={{ ...ACTIVE, billing_status: 'trial', is_trial: false, next_billing_date: null }}
      />,
    )
    expect(screen.getByText(/prueba gratuita, sin fecha de vencimiento/i)).toBeInTheDocument()
    expect(screen.queryByText(/hasta el -/)).toBeNull()
  })

  it('explains what changes when the subscription ends', () => {
    render(<PlanStatusSection status={ACTIVE} />)
    expect(screen.getByText(/qué cambia cuando termina tu suscripción/i)).toBeInTheDocument()
    expect(screen.getByText(/solo lectura/i)).toBeInTheDocument()
    expect(screen.getByText(/no se borra nada/i)).toBeInTheDocument()
  })

  it('invites Semilla to upgrade to Profesional when it is available', () => {
    render(<PlanStatusSection status={ACTIVE} />)
    const link = screen.getByRole('link', { name: /conocer el plan profesional/i })
    expect(link).toHaveAttribute('href', 'https://terracoreapp.co/#precios')
    expect(screen.getByText(/mejora al plan profesional/i)).toBeInTheDocument()
  })

  it('puts Profesional on the waitlist when it is not available yet', () => {
    statusCache.value = { plan: 'semilla', sellable_plans: ['semilla'] }
    render(<PlanStatusSection status={ACTIVE} />)
    const link = screen.getByRole('link', { name: /lista de espera/i })
    expect(link).toHaveAttribute('href', PROFESSIONAL_WAITLIST_URL)
  })

  it('invites Profesional to try Enterprise', () => {
    render(<PlanStatusSection status={{ ...ACTIVE, plan: 'profesional' }} />)
    expect(screen.getByRole('link', { name: /conocer el plan enterprise/i })).toBeInTheDocument()
  })

  it('offers no upgrade on Enterprise, nor to a non-admin', () => {
    const { unmount } = render(<PlanStatusSection status={{ ...ACTIVE, plan: 'enterprise' }} />)
    expect(screen.queryByText(/mejora al plan/i)).toBeNull()
    unmount()
    asAdmin(false)
    render(<PlanStatusSection status={ACTIVE} />)
    expect(screen.queryByText(/mejora al plan/i)).toBeNull()
  })

  it('shows current use against the plan caps', () => {
    render(
      <PlanStatusSection
        status={{
          ...ACTIVE,
          limits: {
            users: { limit: 5, used: 3, remaining: 2, reached: false, next_plan: 'profesional' },
            facilities: {
              limit: 1,
              used: 1,
              remaining: 0,
              reached: true,
              next_plan: 'profesional',
            },
          },
        }}
      />,
    )
    const users = screen.getByRole('progressbar', { name: /usuarios en uso/i })
    expect(users).toHaveAttribute('aria-valuenow', '3')
    expect(users).toHaveAttribute('aria-valuemax', '5')
    expect(screen.getByText('Te quedan 2 disponibles.')).toBeInTheDocument()
    expect(screen.getByText(/llegaste al tope\. mejora a profesional/i)).toBeInTheDocument()
  })
})

describe('planTerm and suggestedPlan', () => {
  it('reads a cancelled subscription as ended', () => {
    expect(planTerm({ ...ACTIVE, billing_status: 'cancelled' }).kind).toBe('ended')
  })

  it('suggests the next plan up, nothing above Enterprise', () => {
    expect(suggestedPlan('semilla')).toBe('profesional')
    expect(suggestedPlan('PROFESIONAL')).toBe('enterprise')
    expect(suggestedPlan('enterprise')).toBeNull()
  })
})

describe('ReferralCodeSection once the code is used', () => {
  it('shows the code read-only with a tip explaining it cannot change', async () => {
    render(<ReferralCodeSection status={{ ...ACTIVE, referral_code: 'DANI' }} onChange={vi.fn()} />)
    expect(screen.queryByRole('textbox')).toBeNull()
    const tip = screen.getByRole('button', { name: /más información: código de referido/i })
    await userEvent.click(tip)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(/una sola vez/i)
  })

  it('shows nothing to fill once a payment was made without a code', () => {
    const { container } = render(<ReferralCodeSection status={ACTIVE} onChange={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
