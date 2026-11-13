import { db } from './db'

/**
 * Acceptance of the Términos, the Política de privacidad and the Política de Habeas Data.
 *
 * The backend keeps the evidence on the user (when, and which version of each
 * document). An account that has none (older than the rule, or invited by an
 * administrator) is told so in `/auth/users/me/` (`terms_acceptance_required`)
 * and must accept to continue: `ProtectedRoute` sends it to `/aceptar-terminos`.
 */

/** Records the acceptance of the signed-in user. Queued when there is no connection. */
export const ACCEPT_TERMS_PATH = '/api/v1/auth/users/me/accept-terms/'

/** One acceptance waits in the queue at most (`dedupe_key` of its pending action). */
export const ACCEPT_TERMS_DEDUPE = 'POST:/auth/users/me/accept-terms/'

/** `code` of the 400 that `POST /auth/google/` answers when creating the account needs it. */
export const TERMS_REQUIRED_CODE = 'terms_required'

export const TERMS_REQUIRED_MESSAGE =
  'Debes aceptar los Términos, la Política de privacidad y la Política de Habeas Data.'

/**
 * Whether a `/auth/users/me/` body says the acceptance is missing.
 *
 * Only an explicit `true` counts. A body without the field (an older backend,
 * or an answer saved before the field existed) means "not required": nobody is
 * kept out of the app, least of all offline, because of data that is not there.
 */
export function meRequiresTerms(me: unknown): boolean {
  return (
    typeof me === 'object' &&
    me !== null &&
    (me as { terms_acceptance_required?: unknown }).terms_acceptance_required === true
  )
}

/**
 * An acceptance made without a connection that still waits to reach the server.
 * While it does, the server (and a fresh `/me`) keep saying it is missing: the
 * user already accepted on this device and is not asked again.
 */
export async function acceptanceQueued(): Promise<boolean> {
  const actions = await db.pending_actions.toArray()
  return actions.some((action) => action.dedupe_key === ACCEPT_TERMS_DEDUPE)
}
