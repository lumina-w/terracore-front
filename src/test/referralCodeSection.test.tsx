import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: vi.fn() }))
vi.mock('@/features/billing/billingService', () => ({ saveReferralCode: vi.fn() }))

import { ReferralCodeSection } from '@/components/billing/ReferralCodeSection'
import { useRole } from '@/hooks/useRole'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { saveReferralCode } from '@/features/billing/billingService'
import type { BillingStatus } from '@/hooks/useBilling'

const STATUS: BillingStatus = {
  plan: 'semilla',
  operation_type: 'mixta',
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: 10,
  has_payment_method: false,
  last_four: null,
  card_brand: null,
  recent_payments: [],
  next_billing_date: null,
  active: true,
  cancellation_requested_at: null,
  cancellation_effective_at: null,
  referral_code: null,
  referral_editable: true,
}

const asAdmin = (isAdmin: boolean) =>
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    isAdmin,
  } as ReturnType<typeof useRole>)

beforeEach(() => {
  vi.clearAllMocks()
  asAdmin(true)
  vi.mocked(useOnlineStatus).mockReturnValue(true)
})

describe('ReferralCodeSection', () => {
  it('shows the saved code read-only, without a form', () => {
    render(
      <ReferralCodeSection
        status={{ ...STATUS, referral_code: 'DANI', referral_editable: false }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText(/Código de referido:/)).toBeInTheDocument()
    expect(screen.getByText('DANI')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /guardar cambios/i })).toBeNull()
  })

  it('renders nothing when there is no code and it can no longer be set', () => {
    const { container } = render(
      <ReferralCodeSection status={{ ...STATUS, referral_editable: false }} onChange={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing for an older cached status without the new fields', () => {
    const old = { ...STATUS } as Partial<BillingStatus>
    delete old.referral_code
    delete old.referral_editable
    const { container } = render(
      <ReferralCodeSection status={old as BillingStatus} onChange={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('does not offer the form to a non-admin', () => {
    asAdmin(false)
    const { container } = render(<ReferralCodeSection status={STATUS} onChange={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('saves the code, uppercased, and shows it with a success notice', async () => {
    vi.mocked(saveReferralCode).mockResolvedValue({ detail: 'ok', referral_code: 'DANI' })
    const onChange = vi.fn()
    render(<ReferralCodeSection status={STATUS} onChange={onChange} />)

    await userEvent.type(screen.getByLabelText(/te recomendó alguien/i), 'dani')
    await userEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => expect(saveReferralCode).toHaveBeenCalledWith('DANI'))
    expect(saveReferralCode).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Código de referido guardado.')).toBeInTheDocument()
    expect(screen.getByText('DANI')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalled()
  })

  it('shows the backend error and keeps the form to correct it', async () => {
    vi.mocked(saveReferralCode).mockRejectedValue(new Error('Código de referido inválido.'))
    render(<ReferralCodeSection status={STATUS} onChange={vi.fn()} />)

    await userEvent.type(screen.getByLabelText(/te recomendó alguien/i), 'NOPE')
    await userEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Código de referido inválido.')
    expect(screen.getByLabelText(/te recomendó alguien/i)).toBeEnabled()
  })

  it('stays usable while offline: the code is saved and sent when the connection returns', async () => {
    vi.mocked(useOnlineStatus).mockReturnValue(false)
    vi.mocked(saveReferralCode).mockResolvedValue({ detail: 'ok', referral_code: 'DANI' })
    render(<ReferralCodeSection status={STATUS} onChange={vi.fn()} />)

    expect(screen.getByText(/sin conexión: guardamos tu código/i)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/te recomendó alguien/i), 'dani')
    await userEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => expect(saveReferralCode).toHaveBeenCalledWith('DANI'))
  })
})
