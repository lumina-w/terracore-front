import { useTenantStatus } from './useTenantStatus'

export function useTrialGuard() {
  const status = useTenantStatus()
  const isBlocked = !!(
    (status?.trial_expired && !status?.active) ||
    status?.billing_status === 'past_due' ||
    status?.billing_status === 'cancelled'
  )
  const isReadOnly = status?.billing_status === 'past_due'
  const needsCard = !!(
    status?.billing_status === 'trial' &&
    !status?.has_payment_method &&
    !status?.trial_ends_at
  )
  return { isBlocked, isReadOnly, needsCard, status }
}
