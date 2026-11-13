import { isTrialReadOnly, trialNeedsCard } from '@/lib/trial'
import { useTenantStatus } from './useTenantStatus'

export function useTrialGuard() {
  const status = useTenantStatus()
  // A trial that ended without a card leaves the account active but read-only on
  // the backend, so it blocks writes here too: otherwise an offline edit would
  // queue up and then wait forever for a server that refuses it.
  // past_due is left out on purpose: it is also read-only, but every guard checks
  // isBlocked first, and a failed charge must open the "update your card" modal,
  // not "buy a plan".
  const isBlocked = !!(
    (status?.trial_expired && !status?.active) ||
    isTrialReadOnly(status) ||
    status?.billing_status === 'cancelled'
  )
  const isReadOnly = status?.billing_status === 'past_due'
  const needsCard = trialNeedsCard(status)
  return { isBlocked, isReadOnly, needsCard, status }
}
