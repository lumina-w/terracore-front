import { fetchWithAuth } from '@/services/auth'
import type { Payment } from '@/hooks/useBilling'

const CANCEL_URL = '/api/v1/billing/cancel/'
const PAYMENT_METHOD_URL = '/api/v1/billing/payment-method/'
const REFERRAL_URL = '/api/v1/billing/referral/'
const PAYMENTS_URL = '/api/v1/billing/payments/'

export type CancellationSchedule = {
  detail: string
  cancellation_requested_at: string | null
  cancellation_effective_at: string | null
  notice_days: number
}

export type CancellationRevocation = {
  detail: string
  next_billing_date: string | null
}

async function parseOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.detail || fallback)
  return body as T
}

/** Schedules the cancellation. Idempotent: repeating it keeps the original date. */
export async function scheduleCancellation(): Promise<CancellationSchedule> {
  const res = await fetchWithAuth(CANCEL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  })
  return parseOrThrow<CancellationSchedule>(res, 'No se pudo programar la cancelación.')
}

/** Undoes a scheduled cancellation that has not taken effect yet. */
export async function revokeCancellation(): Promise<CancellationRevocation> {
  const res = await fetchWithAuth(CANCEL_URL, { method: 'DELETE' })
  return parseOrThrow<CancellationRevocation>(res, 'No se pudo revertir la cancelación.')
}

/**
 * Removes the saved card. `IsAdminRole` only (`back/billing/views.py`), so a
 * non-admin never reaches the confirmation that calls this — same gating as
 * `PaymentMethodSection`'s "add"/"update" flow. A 204 carries no body.
 */
export async function removePaymentMethod(): Promise<void> {
  const res = await fetchWithAuth(PAYMENT_METHOD_URL, { method: 'DELETE' })
  if (res.status === 204) return
  const body = await res.json().catch(() => null)
  throw new Error((body?.detail as string | undefined) ?? 'No se pudo quitar el método de pago.')
}

/** The raw shape `PageNumberPagination` sends: `{count, next, previous, results}`. */
export type PaymentsPage = {
  count: number
  next: string | null
  previous: string | null
  results: Payment[]
}

/** Full, paginated payment history — `billing/payments/`, 20 per page (backend-fixed). */
export async function getPayments(page = 1): Promise<PaymentsPage> {
  const res = await fetchWithAuth(`${PAYMENTS_URL}?page=${page}`)
  return parseOrThrow<PaymentsPage>(res, 'No se pudo cargar el historial de pagos.')
}

export type ReferralSaved = { detail: string; referral_code: string }

/**
 * Saves the referral code once (`billing/referral/`, admin only). The backend
 * refuses a second, different code, and any code once a payment is approved.
 */
export async function saveReferralCode(code: string): Promise<ReferralSaved> {
  const res = await fetchWithAuth(REFERRAL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ referral_code: code.trim().toUpperCase() }),
  })
  return parseOrThrow<ReferralSaved>(res, 'No se pudo guardar el código de referido.')
}
