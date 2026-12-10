import { isTrialReadOnly, trialNeedsCard } from '@/lib/trial'
import { useTenantStatus } from '@/hooks/useTenantStatus'

/**
 * What the account's billing state lets the user do on screen. The backend
 * (`TrialExpiredMiddleware`) refuses the writes of a trial that ended without a
 * card, of an overdue account and of a cancelled one, so the screens stop them
 * first: otherwise an offline edit would queue up and then wait forever for a
 * server that refuses it.
 *
 * `isBlocked` and `isReadOnly` are never both true, because each one opens its
 * own modal and every screen asks `isBlocked` first:
 *
 * - `isBlocked`: there is no plan behind the account (the trial ended, or the
 *   subscription was cancelled). `TrialBlockModal`, "Plan requerido".
 * - `isReadOnly`: there is a plan and its last charge failed (`past_due`).
 *   `PastDueModal`, "Acceso de solo lectura", which sends to the card. While
 *   `past_due` was also part of `isBlocked` this modal could never open.
 *
 * `isExportBlocked` is separate because exporting is not a write of the
 * account's data: an overdue or cancelled account keeps the export flow on the
 * backend, so it can take its data out, and only the trial that ended (which
 * never had a subscription) loses it. Whether the plan sells export and whether
 * the role may ask stay with `useModuleAccess` (`csvExport`) and `useRole`.
 */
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
  const isExportBlocked = !!(status?.trial_expired && status?.is_trial)
  const needsCard = trialNeedsCard(status)
  return { isBlocked, isReadOnly, isExportBlocked, needsCard, status }
}
