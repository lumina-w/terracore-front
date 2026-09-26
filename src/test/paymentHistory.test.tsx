import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// ── Mocks (hoisted before imports) ────────────────────────────────────────────

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getAuthHeader: () => ({}),
}))

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { PaymentHistorySection } from '@/components/billing/PaymentHistorySection'
import { fetchWithAuth } from '@/services/auth'
import type { Payment } from '@/hooks/useBilling'

const jsonResponse = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as Response

const makePayment = (id: string): Payment => ({
  id,
  amount_in_cents: 10_000_00,
  amount_cop: 100_000,
  status: 'approved',
  wompi_reference: `ref-${id}`,
  period_start: '2026-08-01',
  period_end: '2026-08-31',
  created_at: '2026-08-01T10:00:00Z',
})

beforeEach(() => {
  vi.clearAllMocks()
})

// ── billing/payments/ full paginated history, not the status "recent 3" (Audit 1.1) ──

describe('test_payment_history_pagination', () => {
  it('requests page 1 of billing/payments/ on mount', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({ count: 0, next: null, previous: null, results: [] }),
    )
    render(<PaymentHistorySection />)
    await waitFor(() =>
      expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/billing/payments/?page=1'),
    )
    expect(await screen.findByText('Aún no hay pagos registrados.')).toBeInTheDocument()
  })

  it('renders every row of the page and paginates with Siguiente/Anterior', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValueOnce(
      jsonResponse({
        count: 25,
        next: 'http://api/v1/billing/payments/?page=2',
        previous: null,
        results: [makePayment('p1'), makePayment('p2')],
      }),
    )
    render(<PaymentHistorySection />)

    expect(await screen.findAllByText('$ 100.000')).toHaveLength(2)
    const nextButton = screen.getByRole('button', { name: /siguiente/i })
    const prevButton = screen.getByRole('button', { name: /anterior/i })
    expect(prevButton).toBeDisabled()
    expect(nextButton).not.toBeDisabled()

    vi.mocked(fetchWithAuth).mockResolvedValueOnce(
      jsonResponse({
        count: 25,
        next: null,
        previous: 'http://api/v1/billing/payments/?page=1',
        results: [makePayment('p3')],
      }),
    )
    await userEvent.click(nextButton)

    await waitFor(() =>
      expect(fetchWithAuth).toHaveBeenLastCalledWith('/api/v1/billing/payments/?page=2'),
    )
    expect(await screen.findByText('Página 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /siguiente/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /anterior/i })).not.toBeDisabled()
  })

  it('shows the backend error instead of an empty list', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse({ detail: 'No se pudo cargar el historial de pagos.' }, false, 500),
    )
    render(<PaymentHistorySection />)
    expect(await screen.findByText('No se pudo cargar el historial de pagos.')).toBeInTheDocument()
  })
})
