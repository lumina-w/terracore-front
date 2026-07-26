import { fetchWithAuth } from '@/services/auth'

const CANCEL_URL = '/api/v1/billing/cancel/'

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
