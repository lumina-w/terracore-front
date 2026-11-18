import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// ── Mocks (hoisted before imports) ────────────────────────────────────────────

vi.mock('@/hooks/useRole', () => ({
  useRole: vi.fn(),
}))

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getAuthHeader: () => ({}),
}))

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { CancelSubscriptionSection } from '@/components/billing/CancelSubscriptionSection'
import { useRole } from '@/hooks/useRole'
import { fetchWithAuth } from '@/services/auth'
import { fmtLongDate } from '@/lib/dates'
import type { BillingStatus } from '@/hooks/useBilling'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const ACTIVE_STATUS: BillingStatus = {
  plan: 'PROFESIONAL',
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
  next_billing_date: '2026-08-20',
  active: true,
  cancellation_requested_at: null,
  cancellation_effective_at: null,
}

const asAdmin = (isAdmin: boolean) => {
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    currentUserName: null,
    currentUserId: null,
    isAdmin,
    canWrite: true,
    canDelete: isAdmin,
    canExport: true,
    canImport: isAdmin,
  })
}

const jsonResponse = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as Response

beforeEach(() => {
  vi.clearAllMocks()
  asAdmin(true)
})

// ── Visibility is driven by role, not by plan ────────────────────────────────

describe('test_cancel_visible_only_for_admin', () => {
  it('renders the cancel action for an admin', () => {
    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /cancelar suscripción/i })).toBeInTheDocument()
  })

  it('renders nothing for a non-admin', () => {
    asAdmin(false)
    const { container } = render(
      <CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('stays available on the lowest plan, since the gate is the role', () => {
    render(
      <CancelSubscriptionSection
        status={{ ...ACTIVE_STATUS, plan: 'SEMILLA' }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /cancelar suscripción/i })).toBeInTheDocument()
  })

  it('is disabled during the free trial, with a tip that says why', () => {
    render(
      <CancelSubscriptionSection
        status={{ ...ACTIVE_STATUS, billing_status: 'trial', is_trial: true }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /^cancelar suscripción$/i })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: /más información: cancelar suscripción/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/no hay una suscripción paga que cancelar/i)).toBeInTheDocument()
  })

  it('stays enabled when a payment is due, so the charges can be stopped', () => {
    render(
      <CancelSubscriptionSection
        status={{ ...ACTIVE_STATUS, billing_status: 'past_due' }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: /^cancelar suscripción$/i })).toBeEnabled()
  })
})

// ── Confirmation flow ─────────────────────────────────────────────────────────

describe('test_cancel_requires_explicit_confirmation', () => {
  it('opening the modal does not call the endpoint', async () => {
    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))

    expect(screen.getByRole('dialog', { name: /cancelar suscripción/i })).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('backing out of the modal leaves the subscription untouched', async () => {
    const onChange = vi.fn()
    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))
    await userEvent.click(screen.getByRole('button', { name: /volver/i }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('confirming POSTs to the cancel endpoint', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({
        detail: 'Cancelación programada.',
        cancellation_requested_at: '2026-07-24T10:00:00Z',
        cancellation_effective_at: '2026-08-23',
        notice_days: 30,
      }),
    )

    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar cancelación/i }))

    expect(fetchWithAuth).toHaveBeenCalledWith(
      '/api/v1/billing/cancel/',
      expect.objectContaining({ method: 'POST' }),
    )
  })
})

// ── The effective date comes from the backend, never from a local guess ──────

describe('test_cancel_shows_backend_effective_date', () => {
  it('shows the date returned by the POST, not an estimate', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({
        detail: 'Cancelación programada.',
        cancellation_requested_at: '2026-07-24T10:00:00Z',
        cancellation_effective_at: '2026-08-23',
        notice_days: 30,
      }),
    )

    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar cancelación/i }))

    expect(await screen.findByText(/23 de agosto de 2026/i)).toBeInTheDocument()
  })

  it('shows the scheduled date on reload, from the billing status', () => {
    render(
      <CancelSubscriptionSection
        status={{
          ...ACTIVE_STATUS,
          cancellation_requested_at: '2026-07-24T10:00:00Z',
          cancellation_effective_at: '2026-08-23',
        }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText(/23 de agosto de 2026/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^cancelar suscripción$/i })).toBeNull()
  })

  it('formats a date-only value without slipping to the previous day', () => {
    expect(fmtLongDate('2026-08-23')).toBe('23 de agosto de 2026')
  })

  it('refetches the status once the cancellation is acknowledged', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({
        detail: 'Cancelación programada.',
        cancellation_requested_at: '2026-07-24T10:00:00Z',
        cancellation_effective_at: '2026-08-23',
        notice_days: 30,
      }),
    )
    const onChange = vi.fn()

    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar cancelación/i }))
    await userEvent.click(await screen.findByRole('button', { name: /entendido/i }))

    expect(onChange).toHaveBeenCalledOnce()
  })

  it('surfaces the backend error instead of claiming success', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({ detail: 'Tu suscripción ya está cancelada.' }, false, 400),
    )

    render(<CancelSubscriptionSection status={ACTIVE_STATUS} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /cancelar suscripción/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar cancelación/i }))

    expect(await screen.findByText(/ya está cancelada/i)).toBeInTheDocument()
    expect(screen.queryByText(/cancelación programada/i)).toBeNull()
  })
})

// ── Reverting, which the backend supports via DELETE ─────────────────────────

describe('test_cancel_can_be_reverted', () => {
  const SCHEDULED: BillingStatus = {
    ...ACTIVE_STATUS,
    cancellation_requested_at: '2026-07-24T10:00:00Z',
    cancellation_effective_at: '2026-08-23',
  }

  it('offers to revert while the cancellation is only scheduled', () => {
    render(<CancelSubscriptionSection status={SCHEDULED} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /revertir cancelación/i })).toBeInTheDocument()
  })

  it('reverting DELETEs the cancel endpoint and refetches', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({
        detail: 'Cancelación revocada.',
        next_billing_date: '2026-08-20',
      }),
    )
    const onChange = vi.fn()

    render(<CancelSubscriptionSection status={SCHEDULED} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /revertir cancelación/i }))

    expect(fetchWithAuth).toHaveBeenCalledWith(
      '/api/v1/billing/cancel/',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('does not offer to revert once the cancellation has been applied', () => {
    render(
      <CancelSubscriptionSection
        status={{ ...SCHEDULED, billing_status: 'cancelled', next_billing_date: null }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /revertir cancelación/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^cancelar suscripción$/i })).toBeNull()
    expect(screen.getByText(/suscripción está cancelada/i)).toBeInTheDocument()
  })
})
