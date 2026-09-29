/**
 * Whether the backend said the account is inactive.
 *
 * `TenantMiddleware` answers `403 {"detail": "...", "code": "tenant_inactive"}`
 * to every request of a tenant with `Tenant.active=False` (a trial that ended
 * without a payment method), except the few routes the account needs to
 * understand what happens and reactivate itself. Every screen would show its own
 * generic error for that, so `fetchWithAuth` reports it here once and a single
 * screen (`TenantInactiveScreen`) explains it.
 *
 * A plain module store rather than a React context because the one that writes
 * it, `fetchWithAuth`, lives outside the component tree. The flag is idempotent:
 * marking it again while it is set changes nothing and wakes nobody, so a burst
 * of failing requests cannot stack more than one screen.
 */

export const TENANT_INACTIVE_CODE = 'tenant_inactive'

let inactive = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of [...listeners]) listener()
}

/** True when a body parsed from a 403 carries the `tenant_inactive` code. */
export function isTenantInactiveBody(body: unknown): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as { code?: unknown }).code === TENANT_INACTIVE_CODE
  )
}

export function isTenantInactive(): boolean {
  return inactive
}

export function markTenantInactive(): void {
  if (inactive) return
  inactive = true
  emit()
}

/** The flag belongs to one session: logging out or in starts from a clean slate. */
export function clearTenantInactive(): void {
  if (!inactive) return
  inactive = false
  emit()
}

export function subscribeTenantInactive(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
