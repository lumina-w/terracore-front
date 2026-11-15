import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// The card and the payments are the administrator's: the backend answers 403 to
// any other role on `payment-method/` and `payments/`, and sends them
// `/billing/status/` without the card. The menu hides Suscripción from them, but
// the url still opens it, so the page must not draw (nor request) those two.
vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
vi.mock('@/hooks/useBilling', () => ({ useBilling: vi.fn() }))
vi.mock('@/components/billing/PaymentMethodSection', () => ({
  PaymentMethodSection: () => <div>seccion-metodo-de-pago</div>,
}))
vi.mock('@/components/billing/PaymentHistorySection', () => ({
  PaymentHistorySection: () => <div>seccion-historial-de-pagos</div>,
}))
vi.mock('@/components/billing/ReferralCodeSection', () => ({
  ReferralCodeSection: () => <div>seccion-referido</div>,
}))
vi.mock('@/components/billing/CancelSubscriptionSection', () => ({
  CancelSubscriptionSection: () => <div>seccion-cancelacion</div>,
}))

import { BillingPage } from '@/features/billing/billing-page'
import { useBilling, type BillingStatus } from '@/hooks/useBilling'
import { useRole } from '@/hooks/useRole'

const STATUS: BillingStatus = {
  plan: 'profesional',
  operation_type: 'mixta',
  billing_status: 'active',
  is_trial: false,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: null,
  has_payment_method: true,
  last_four: null,
  card_brand: null,
  recent_payments: [],
  next_billing_date: '2026-12-20',
  active: true,
  cancellation_requested_at: null,
  cancellation_effective_at: null,
}

function as(role: 'admin' | 'operator' | 'readonly') {
  const isAdmin = role === 'admin'
  vi.mocked(useRole).mockReturnValue({
    role,
    currentUserName: null,
    currentUserId: null,
    isAdmin,
    canWrite: role !== 'readonly',
    canDelete: isAdmin,
    canExport: role !== 'readonly',
    canImport: isAdmin,
  })
}

beforeEach(() => {
  vi.mocked(useBilling).mockReturnValue({
    data: STATUS,
    loading: false,
    error: null,
    refetch: vi.fn(),
    updateOperationType: vi.fn(),
  } as unknown as ReturnType<typeof useBilling>)
})

describe('Suscripción: the card and the payments are the administrator’s', () => {
  it('draws the payment method and the payment history for an administrator', () => {
    as('admin')
    render(<BillingPage />)
    expect(screen.getByText('seccion-metodo-de-pago')).toBeInTheDocument()
    expect(screen.getByText('seccion-historial-de-pagos')).toBeInTheDocument()
  })

  for (const role of ['operator', 'readonly'] as const) {
    it(`draws neither for a ${role}, and keeps the rest of the page`, () => {
      as(role)
      render(<BillingPage />)
      expect(screen.queryByText('seccion-metodo-de-pago')).toBeNull()
      expect(screen.queryByText('seccion-historial-de-pagos')).toBeNull()
      expect(screen.getByText('Estado del plan')).toBeInTheDocument()
      expect(screen.getByText('seccion-referido')).toBeInTheDocument()
    })
  }
})
