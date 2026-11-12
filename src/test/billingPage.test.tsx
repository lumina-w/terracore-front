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

// The card form asks Wompi for its two documents when it opens: no test here
// is about them (see cardAcceptance.test.tsx), and none may reach the network.
vi.mock('@/lib/wompi', () => ({
  tokenizeCard: vi.fn(),
  fetchAcceptanceTokens: vi.fn().mockResolvedValue({
    terms: { token: 'terms-token', permalink: 'https://wompi.co/terminos.pdf' },
    personalData: { token: 'personal-data-token', permalink: 'https://wompi.com/datos.pdf' },
  }),
}))

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { PaymentMethodSection } from '@/components/billing/PaymentMethodSection'
import { PaymentRow } from '@/features/billing/billing-page'
import { PLAN_COLOR, PAYMENT_LABEL } from '@/features/billing/labels'
import { useRole } from '@/hooks/useRole'
import { fetchWithAuth } from '@/services/auth'
import type { BillingStatus, Payment } from '@/hooks/useBilling'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BASE_STATUS: BillingStatus = {
  plan: 'profesional',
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

const PAYMENT: Payment = {
  id: 'p1',
  amount_in_cents: 15_000_00,
  amount_cop: 150_000,
  status: 'approved',
  wompi_reference: 'ref-1',
  period_start: '2026-08-01',
  period_end: '2026-08-31',
  created_at: '2026-08-01T10:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  asAdmin(true)
})

// ── Payment amount and status come from the real backend shape ──────────────

describe('test_payment_row_reads_real_backend_shape', () => {
  it('renders the COP amount from amount_cop, never "$ NaN"', () => {
    render(<PaymentRow payment={PAYMENT} />)
    expect(screen.getByText('$ 150.000')).toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).toBeNull()
  })

  it('has a label for every real Payment.Status value, including error', () => {
    for (const status of ['pending', 'approved', 'declined', 'error'] as const) {
      expect(PAYMENT_LABEL[status]).toBeDefined()
    }
    render(<PaymentRow payment={{ ...PAYMENT, status: 'error' }} />)
    expect(screen.getByText('Error')).toBeInTheDocument()
  })
})

// ── PLAN_COLOR keys match the lowercase plan values the API sends ───────────

describe('test_plan_color_keys_are_lowercase', () => {
  it('resolves every real Tenant.Plan value', () => {
    expect(PLAN_COLOR['semilla']).toBeDefined()
    expect(PLAN_COLOR['profesional']).toBeDefined()
    expect(PLAN_COLOR['enterprise']).toBeDefined()
  })

  it('no longer keys on the uppercase form the badge never receives', () => {
    expect(PLAN_COLOR['SEMILLA']).toBeUndefined()
    expect(PLAN_COLOR['PROFESIONAL']).toBeUndefined()
    expect(PLAN_COLOR['ENTERPRISE']).toBeUndefined()
  })
})

// ── The card form is gated to admins, since only they can call payment-method/ ──

describe('test_card_form_gated_by_role', () => {
  it('lets an admin open the form to add a card', async () => {
    render(
      <PaymentMethodSection
        status={{ ...BASE_STATUS, has_payment_method: false, last_four: null, card_brand: null }}
        onChange={vi.fn()}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /agregar tarjeta/i }))
    expect(screen.getByLabelText(/número de tarjeta/i)).toBeInTheDocument()
  })

  it('never shows the form to a non-admin, only a clear message', () => {
    asAdmin(false)
    render(
      <PaymentMethodSection
        status={{ ...BASE_STATUS, has_payment_method: false, last_four: null, card_brand: null }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /agregar tarjeta/i })).toBeNull()
    expect(screen.queryByLabelText(/número de tarjeta/i)).toBeNull()
    expect(screen.getByText(/solo un administrador puede agregar/i)).toBeInTheDocument()
  })

  it('a non-admin with a card on file gets a message instead of "Actualizar tarjeta"', () => {
    asAdmin(false)
    render(<PaymentMethodSection status={BASE_STATUS} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /actualizar tarjeta/i })).toBeNull()
    expect(screen.getByText(/solo un administrador puede actualizar/i)).toBeInTheDocument()
  })
})

// ── last_four/card_brand never render literally as "undefined" ──────────────

describe('test_card_fields_never_render_as_undefined', () => {
  it('falls back to a generic label when the backend has not sent last_four yet', () => {
    render(
      <PaymentMethodSection
        status={{
          ...BASE_STATUS,
          has_payment_method: true,
          last_four: undefined as unknown as string | null,
          card_brand: undefined as unknown as string | null,
        }}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Tarjeta guardada')).toBeInTheDocument()
    expect(screen.queryByText(/undefined/)).toBeNull()
  })

  it('shows the masked number and brand once the backend sends them', () => {
    render(<PaymentMethodSection status={BASE_STATUS} onChange={vi.fn()} />)
    expect(screen.getByText('•••• •••• •••• 4242')).toBeInTheDocument()
    expect(screen.getByText('visa')).toBeInTheDocument()
  })
})

// ── "Quitar" removes the card with a confirmation, admin only (Audit 1.1) ────

describe('test_remove_payment_method', () => {
  it('never offers "Quitar" to a non-admin', () => {
    asAdmin(false)
    render(<PaymentMethodSection status={BASE_STATUS} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^quitar$/i })).toBeNull()
  })

  it('asks for confirmation before calling DELETE', async () => {
    render(<PaymentMethodSection status={BASE_STATUS} onChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /^quitar$/i }))
    expect(screen.getByRole('dialog', { name: /quitar método de pago/i })).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('calls DELETE billing/payment-method/ and refetches on confirm', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(null, true, 204))
    const onChange = vi.fn()
    render(<PaymentMethodSection status={BASE_STATUS} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /^quitar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /quitar tarjeta/i }))

    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/billing/payment-method/', {
      method: 'DELETE',
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: /quitar método de pago/i })).toBeNull()
  })

  it('shows the backend error and does not close or refetch on failure', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({ detail: 'No se pudo quitar la tarjeta.' }, false, 400),
    )
    const onChange = vi.fn()
    render(<PaymentMethodSection status={BASE_STATUS} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /^quitar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /quitar tarjeta/i }))

    expect(await screen.findByText('No se pudo quitar la tarjeta.')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: /quitar método de pago/i })).toBeInTheDocument()
  })
})
