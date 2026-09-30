/**
 * What the account can do once its trial is over or still running, read from the
 * `/billing/status/` fields. Kept as plain functions of the status because two
 * places need the same answer from two different hooks: `useTrialGuard` (fed by
 * `useTenantStatus`) and `AppLayout` (fed by `useBilling`).
 */
export interface TrialFields {
  billing_status: string
  trial_expired: boolean
  active: boolean
  has_payment_method: boolean
}

/**
 * The trial is over, no plan took its place and the account is still active.
 * This is what a signup that never added a card becomes on day 14: the backend
 * keeps answering reads and refuses every write (`TrialExpiredMiddleware`, a
 * `403` with `billing_status: "trial"`), so the data stays visible and only the
 * writes need to be stopped on screen.
 *
 * An inactive account is not this: nothing can be read there, and
 * `TenantInactiveScreen` is the one that speaks for it.
 */
export function isTrialReadOnly(status: TrialFields | null | undefined): boolean {
  return !!status && status.billing_status === 'trial' && status.trial_expired && status.active
}

/**
 * A trial that is still running and has no card behind it. The trial runs from
 * the signup, so the card is not needed to start it: it is what lets the
 * account continue once the trial ends.
 */
export function trialNeedsCard(status: TrialFields | null | undefined): boolean {
  return (
    !!status &&
    status.billing_status === 'trial' &&
    status.active &&
    !status.trial_expired &&
    !status.has_payment_method
  )
}
