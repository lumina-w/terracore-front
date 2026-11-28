import { apiErrorMessage } from '@/lib/apiError'
import { clearWeatherCache } from '@/lib/weather'
import { normalizeEmail } from '@/lib/email'
import { cacheMerge, isQueueable, queueOfflineWrite } from '@/lib/pendingActions'
import { ACCEPT_TERMS_PATH } from '@/lib/terms'
import { clearLocalData } from '@/lib/localData'
import { clearTenantInactive, isTenantInactiveBody, markTenantInactive } from '@/lib/tenantInactive'
import {
  isCacheable,
  markFresh,
  markStale,
  offlineFallback,
  readCached,
  storeResponse,
} from '@/lib/apiCache'
import { clearStatusCache } from '@/lib/statusCache'
import { dropVault, rewrapVault, sealSession } from '@/lib/offlineVault'
import { announceActivity, mayChangeActivity } from '@/lib/activity'

const BASE_URL = import.meta.env.VITE_API_URL as string

/** When the tokens were last renewed (ms), to keep the sliding refresh window alive. */
const REFRESHED_AT_KEY = 'tc_refreshed_at'

/**
 * The refresh token is an HttpOnly cookie (`tc_refresh`, path `/api/v1/auth/`) that this code
 * never sees. `tc_refresh` in localStorage only holds this marker, meaning "a session exists".
 * A device signed in before the cookie still holds the real token there: the next refresh
 * sends it once in the body and the server moves it to the cookie.
 */
export const COOKIE_SESSION = 'cookie'
/** Sent with a cookie-based refresh or logout; a cross-site form cannot set it. */
const AUTH_HEADER = { 'X-TerraCore-Auth': '1' }

function refreshBody(stored: string | null): string {
  return stored && stored !== COOKIE_SESSION ? JSON.stringify({ refresh: stored }) : '{}'
}

export class AuthError extends Error {
  readonly status: number
  readonly fields?: Record<string, string>
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'AuthError'
    this.status = status
    this.fields = fields
  }
}

/**
 * The message to show for a failed auth request. A field error ("Mínimo 10
 * caracteres.") wins over the generic `detail` the backend puts in front of it,
 * through the shared `apiErrorMessage`.
 */
export const TOO_MANY_ATTEMPTS =
  'Demasiados intentos. Espera unos minutos antes de intentarlo de nuevo.'

function parseErrorMessage(status: number, body: unknown, tooManyOn503 = false): string {
  if (status === 401) return 'Tu sesión expiró. Inicia sesión de nuevo.'
  // The rate limit answers 429 (DRF) or a bare 503 (nginx, no JSON body): both mean
  // "too many attempts", not a server fault, and neither carries a message to show.
  if (status === 429 || (status === 503 && tooManyOn503)) return TOO_MANY_ATTEMPTS
  if (status >= 500) return 'Error del servidor. Intenta más tarde.'
  return apiErrorMessage(body) ?? 'Datos inválidos. Verifica los campos.'
}

export async function loginUser(
  email: string,
  password: string,
): Promise<{ access: string; refresh?: string; must_change_password?: boolean }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/auth/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizeEmail(email), password }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }

  const body = await res.json().catch(() => ({}))
  // The backend answers every failed login with the same 400, whether the
  // email does not exist, the password is wrong or the account is not
  // confirmed yet, so nobody can probe which emails have an account.
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body, true))
  return body
}

export async function registerUser(
  fullName: string,
  email: string,
  password: string,
  farmName: string,
  licenseCode = '',
  phone = '',
  position = '',
  documento = '',
  company_direction = '',
  nit = '',
  nombreLegal = '',
  referralCode = '',
  documentoTipo = '',
  // The "Acepto los Términos y la Política de privacidad" checkbox of the form.
  // The backend refuses the signup without it and stores when it was accepted.
  acceptTerms = false,
): Promise<{ detail: string }> {
  let res: Response
  try {
    const body: Record<string, string | boolean> = {
      full_name: fullName,
      email: normalizeEmail(email),
      password,
      farm_name: farmName,
      accept_terms: acceptTerms,
    }
    if (phone) body.phone = phone
    if (position) body.position = position
    if (documento) {
      body.documento = documento
      if (documentoTipo) body.documento_tipo = documentoTipo
    }
    if (company_direction) body.company_direction = company_direction
    if (nit) body.nit = nit
    if (nombreLegal) body.nombre_legal = nombreLegal
    if (licenseCode.trim()) body.license_code = licenseCode.trim().toUpperCase()
    if (referralCode.trim()) body.referral_code = referralCode.trim().toUpperCase()
    res = await fetch(`${BASE_URL}/auth/register/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const fields: Record<string, string> = {}

    if (typeof data.errors === 'object' && data.errors !== null) {
      for (const [k, v] of Object.entries(data.errors)) {
        fields[k] = Array.isArray(v) ? String(v[0]) : String(v)
      }
    } else {
      for (const [k, v] of Object.entries(data)) {
        if (k !== 'detail') fields[k] = Array.isArray(v) ? String(v[0]) : String(v)
      }
    }

    throw new AuthError(
      res.status,
      parseErrorMessage(res.status, data),
      Object.keys(fields).length ? fields : undefined,
    )
  }
  return data
}

export async function confirmEmail(
  email: string,
  code: string,
): Promise<{ access: string; refresh?: string }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/auth/confirm-email/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizeEmail(email), code }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }

  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
  return body
}

/**
 * Older builds had a "Recordarme" box: without it the tokens went to `sessionStorage` and died
 * with the tab. The session is now always persistent, so a session that is still alive there
 * moves to `localStorage` and stops being the odd one out.
 */
function adoptLegacySession(): void {
  try {
    for (const key of ['tc_access', 'tc_refresh']) {
      const value = sessionStorage.getItem(key)
      if (value === null) continue
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
      sessionStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing to move.
  }
}

function getToken(key: string): string | null {
  adoptLegacySession()
  return localStorage.getItem(key)
}

/**
 * Stores a new session. It is always persistent, like a music app: it survives closing the
 * browser or the installed app, a reboot and days without a connection, and it only ends with
 * "Cerrar sesión" or when the server itself refuses the refresh token.
 */
export function saveTokens(access: string, _refresh?: string): void {
  // A new session starts from a clean slate: the "inactive account" of the
  // previous one says nothing about the account that just signed in.
  clearTenantInactive()
  localStorage.setItem('tc_access', access)
  // Never the token itself: the server keeps it in the HttpOnly cookie.
  localStorage.setItem('tc_refresh', COOKIE_SESSION)
  localStorage.setItem(REFRESHED_AT_KEY, String(Date.now()))
  sessionStorage.removeItem('tc_access')
  sessionStorage.removeItem('tc_refresh')
}

export function getStoredToken(): string | null {
  return getToken('tc_access')
}

/** Set when the app signs the user out on its own, so the login page can say why. */
export const SESSION_ENDED_KEY = 'tc_session_ended'

/**
 * Ends a session the server refused to renew (expired, revoked, or the user was
 * deactivated) and goes to the login, which explains it instead of just
 * appearing.
 */
function endRejectedSession(): void {
  clearTokens()
  // The sealed tokens are the ones the server just refused: nothing to come back to.
  dropVault()
  sessionStorage.setItem(SESSION_ENDED_KEY, '1')
  window.location.href = '/ingresar'
}

export function clearTokens({ keepAccountCache = false } = {}): void {
  clearTenantInactive()
  if (!keepAccountCache) {
    clearStatusCache()
    clearWeatherCache()
  }
  localStorage.removeItem('tc_access')
  localStorage.removeItem('tc_refresh')
  localStorage.removeItem(REFRESHED_AT_KEY)
  sessionStorage.removeItem('tc_access')
  sessionStorage.removeItem('tc_refresh')
}

export function getAuthHeader(): { Authorization: string } | Record<string, never> {
  const token = getToken('tc_access')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function forgotPasswordUser(email: string): Promise<{ detail: string }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/auth/forgot-password/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizeEmail(email) }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }

  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body, true))
  return body
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<{ detail: string }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/auth/reset-password/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, new_password: newPassword }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }

  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
  return body
}

/**
 * Redeems a license code with an access token that is not stored yet: the
 * Google onboarding holds the new user's tokens until the profile is saved.
 */
export async function activateLicenseWithToken(
  access: string,
  licenseCode: string,
): Promise<{ detail: string; plan?: string }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/billing/activate/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` },
      body: JSON.stringify({ license_code: licenseCode }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
  return body
}

/**
 * Saves the referral code (the seller who brought the customer) with an access
 * token that is not stored yet, same as `activateLicenseWithToken`. The backend
 * keeps it once (set-once): repeating the same code is a no-op, a different one
 * is refused.
 */
export async function setReferralCodeWithToken(
  access: string,
  referralCode: string,
): Promise<{ detail: string; referral_code: string }> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}/billing/referral/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access}` },
      body: JSON.stringify({ referral_code: referralCode }),
    })
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
  return body
}

type RefreshOutcome = 'refreshed' | 'rejected' | 'unavailable'

let refreshInFlight: Promise<RefreshOutcome> | null = null

/** Password changes sent whose answer has not been read yet (see `changePassword`). */
let passwordChangesInFlight = 0

/**
 * Trades the stored refresh token for a new pair.
 *
 * The backend rotates refresh tokens and blacklists the one it received
 * (`ROTATE_REFRESH_TOKENS` + `BLACKLIST_AFTER_ROTATION`), so the new refresh
 * must replace the old one, in the same storage the session lives in. Keeping
 * the old one made the second refresh fail and logged the user out.
 *
 * - `refreshed`: new tokens stored.
 * - `rejected`: the server refused the refresh token (400/401), the session is over.
 * - `unavailable`: the server answered something else (5xx, 429): the session
 *   may still be valid, so it is kept. Also a refusal while a password change
 *   of this device is in flight: the server closes the old pair when it applies
 *   the change, before its answer brings the new one, so that refusal says
 *   nothing yet.
 * A network failure rejects with the `fetch` TypeError: the server was not
 * reached, which says nothing about the session either.
 */
async function runRefresh(): Promise<RefreshOutcome> {
  const refresh = getToken('tc_refresh')
  if (!refresh) return 'rejected'
  const startedAt = localStorage.getItem(REFRESHED_AT_KEY)
  // Another tab renewed the session while this request was out: the cookie it
  // got is the valid one, so this tab keeps the session.
  const renewedElsewhere = () => localStorage.getItem(REFRESHED_AT_KEY) !== startedAt

  const res = await fetch(`${BASE_URL}/auth/refresh/`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...AUTH_HEADER },
    body: refreshBody(refresh),
  })

  if (!res.ok) {
    const current = getToken('tc_refresh')
    if (current && (current !== refresh || renewedElsewhere())) return 'refreshed'
    if (passwordChangesInFlight > 0) return 'unavailable'
    return res.status === 400 || res.status === 401 ? 'rejected' : 'unavailable'
  }

  const data = await res.json().catch(() => null)
  if (!data || typeof data.access !== 'string') return 'unavailable'
  // A logout cleared the session while the request was out: do not bring it back.
  const current = getToken('tc_refresh')
  if (!current) return 'rejected'
  localStorage.setItem('tc_access', data.access)
  localStorage.setItem('tc_refresh', COOKIE_SESSION)
  localStorage.setItem(REFRESHED_AT_KEY, String(Date.now()))
  return 'refreshed'
}

/**
 * One refresh at a time. Several requests that get a 401 together share the
 * refresh already in flight instead of each sending the same refresh token,
 * which the backend would accept once and blacklist for the rest.
 */
function refreshSession(): Promise<RefreshOutcome> {
  if (!refreshInFlight) {
    refreshInFlight = runRefresh().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

/** Renew the session this long before the access token expires. */
const REFRESH_AHEAD_MS = 60 * 60 * 1000
/** Renew at least this often while the app is in use, so the refresh token keeps sliding. */
const REFRESH_EVERY_MS = 24 * 60 * 60 * 1000

/** Expiry of the stored access token in ms, or null when it cannot be read. */
export function accessTokenExpiry(): number | null {
  try {
    const token = getToken('tc_access')
    if (!token) return null
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const exp = JSON.parse(atob(payload)).exp
    return typeof exp === 'number' ? exp * 1000 : null
  } catch {
    return null
  }
}

/**
 * Renews the session in the background when the access token is expired, about to expire or
 * was not renewed for a day. It is meant to run when the app opens, when the connection comes
 * back and when the app becomes visible again: after days offline the user then finds the
 * session already renewed instead of paying for a failed request first.
 *
 * Only a refresh the server refuses (400/401) ends the session. No network, a 5xx or a 429
 * leave everything as it is for the next attempt.
 */
export async function refreshSessionIfDue(): Promise<void> {
  if (!getToken('tc_refresh')) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  const expiry = accessTokenExpiry()
  // A token whose expiry cannot be read says nothing about being due: leave it to the 401 path.
  if (expiry === null) return
  const refreshedAt = Number(localStorage.getItem(REFRESHED_AT_KEY)) || 0
  const fresh =
    expiry - Date.now() > REFRESH_AHEAD_MS && Date.now() - refreshedAt < REFRESH_EVERY_MS
  if (fresh) return
  try {
    if ((await refreshSession()) === 'rejected') endRejectedSession()
  } catch {
    // Server not reached: the session is still valid, try again at the next trigger.
  }
}

export async function refreshAccessToken(): Promise<boolean> {
  try {
    return (await refreshSession()) === 'refreshed'
  } catch {
    return false
  }
}

export async function fetchAllPages<T>(firstUrl: string): Promise<T[]> {
  const firstRes = await fetchWithAuth(firstUrl)
  if (!firstRes.ok) throw new Error(String(firstRes.status))
  const firstData = await firstRes.json()

  const firstPage: T[] = Array.isArray(firstData) ? firstData : (firstData.results ?? [])

  const all: T[] = [...firstPage]

  let nextRaw: string | null = firstData.next ?? null
  while (nextRaw) {
    let nextUrl: string
    try {
      const parsed = new URL(nextRaw)
      nextUrl = parsed.pathname + parsed.search
    } catch {
      nextUrl = nextRaw
    }
    const res = await fetchWithAuth(nextUrl)
    if (!res.ok) break
    const data = await res.json()
    const items: T[] = Array.isArray(data) ? data : (data.results ?? [])
    all.push(...items)
    nextRaw = data.next ?? null
  }
  return all
}

/**
 * `fetch` with the access token, renewing the session once on a 401.
 *
 * Only a refresh the server refuses ends the session. If the refresh cannot
 * reach the server, the TypeError propagates like any other network failure
 * (offline writes get queued, reads show the connection error) and the user
 * stays signed in; if the server answers the refresh with anything else, the
 * original 401 is returned and the session is kept. A GET that cannot reach the
 * server is answered from the last saved copy when there is one; any other
 * unreachable request rejects with an `OfflineError` (a `TypeError`).
 *
 * A `403 tenant_inactive` is reported to the global store that
 * `TenantInactiveScreen` reads. The response is still returned untouched, so
 * each caller keeps its own error handling under the screen.
 */
export async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase()
  let res: Response
  try {
    res = await fetchRenewingSession(url, options)
  } catch (err) {
    // The server was not reached (no network, DNS, TLS): that says nothing
    // about the session. A read gets the last saved answer; a write that is
    // not a record of a synced model is queued and answered as accepted
    // (`lib/pendingActions.ts`); any other write fails with a message the user
    // can act on (see `lib/apiCache.ts`).
    if (!(err instanceof TypeError)) throw err
    if (err instanceof RequestTimeoutError) {
      // A write that timed out may have reached the server: queueing it could
      // apply it twice, so the user decides. A read can still use its saved copy.
      const cached = method === 'GET' && isCacheable(url, method) ? await readCached(url) : null
      if (!cached) throw err
      markStale()
      return cached
    }
    if (method !== 'GET' && isQueueable(url, method)) return queueOfflineWrite(url, options)
    return offlineFallback(url, method)
  }

  if (isCacheable(url, method)) {
    if (res.ok) {
      markFresh()
      storeResponse(url, res)
    } else if (res.status === 502 || res.status === 503 || res.status === 504) {
      // A proxy answering for a server that is down is the same as no server.
      const cached = await readCached(url)
      if (cached) {
        markStale()
        return cached
      }
    }
  }
  await reportTenantInactive(res)
  // The backend logs every change, the author's included: tell the feeds on
  // screen (panel, historial, campana) to load it again.
  if (res.ok && mayChangeActivity(url, method)) announceActivity()
  return res
}

/**
 * Flags the account as inactive when the answer is the backend's
 * `403 {"code": "tenant_inactive"}`. Only requests made with a session get here
 * (the login and the other public calls use `fetch` directly), and the check
 * runs on the final answer, so a retry after a token refresh is covered too
 * without ever calling the refresh again.
 */
async function reportTenantInactive(res: Response): Promise<void> {
  if (res.status !== 403) return
  // A response that lands after the logout must not mark the next session.
  if (!getToken('tc_access')) return
  try {
    // A clone, so the caller can still read the body.
    const body: unknown = await res.clone().json()
    if (isTenantInactiveBody(body)) markTenantInactive()
  } catch {
    // Not JSON (a proxy page, an empty body): it says nothing about the tenant.
  }
}

/**
 * `fetchWithAuth` without the offline fallback: a request that cannot reach the
 * server rejects with a `TypeError`. The queue of deferred actions replays
 * through this, so a replay that fails stays queued instead of being queued
 * again.
 */
export async function fetchLive(url: string, options: RequestInit = {}): Promise<Response> {
  const res = await fetchRenewingSession(url, options)
  await reportTenantInactive(res)
  return res
}

export const REQUEST_TIMEOUT_MESSAGE =
  'El servidor tardó demasiado en responder. Revisa tu conexión e intenta de nuevo.'

/**
 * A request that got no answer in time. A `TypeError`, like a dropped
 * connection, because neither says whether the server got the request: the
 * outbox and the queue replay treat it the same way, and their writes are
 * idempotent.
 */
export class RequestTimeoutError extends TypeError {
  constructor() {
    super(REQUEST_TIMEOUT_MESSAGE)
    this.name = 'RequestTimeoutError'
  }
}

export const REQUEST_TIMEOUT_MS = 30_000
/** Imports, exports and `/sync/` move whole files or tables in one request. */
export const LONG_REQUEST_TIMEOUT_MS = 120_000

function timeoutFor(url: string): number {
  return /\/(import|export|sync)/.test(url) ? LONG_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS
}

/**
 * `fetch` that gives up when the server does not answer in time, so no
 * spinner waits forever. Only the wait for the response is bounded, not the
 * read of its body.
 */
async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const outer = init.signal
  if (outer?.aborted) controller.abort(outer.reason)
  else outer?.addEventListener('abort', () => controller.abort(outer.reason), { once: true })

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutFor(url))
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err) {
    if (timedOut) throw new RequestTimeoutError()
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function fetchRenewingSession(url: string, options: RequestInit): Promise<Response> {
  const makeHeaders = () => ({
    ...getAuthHeader(),
    ...((options.headers as Record<string, string>) ?? {}),
  })

  const sentToken = getToken('tc_access')
  const res = await timedFetch(url, { ...options, headers: makeHeaders() })
  if (res.status !== 401) return res

  // Another request renewed the session while this one was in flight: retry
  // with the new token instead of spending another refresh.
  const currentToken = getToken('tc_access')
  if (currentToken && currentToken !== sentToken) {
    return timedFetch(url, { ...options, headers: makeHeaders() })
  }

  const outcome = await refreshSession()
  if (outcome === 'refreshed') return timedFetch(url, { ...options, headers: makeHeaders() })
  if (outcome === 'rejected') endRejectedSession()
  return res
}

/**
 * `oldPassword` is null for an account that has no password yet (Google signup,
 * `has_usable_password === false`): the backend then takes no `current_password`.
 *
 * Changing the password closes every session of the user on the server, the one
 * that asked for it included, and the answer carries the pair that keeps this
 * device signed in: it is stored here, so every caller (the profile, the forced
 * change of `/cambiar-clave`) gets it. An older backend sends no pair and closes
 * nothing, so the stored one stays. The change is never queued (see
 * `lib/pendingActions.ts`): there is no later replay that would need the pair.
 */
export async function changePassword(
  oldPassword: string | null,
  newPassword: string,
): Promise<{ detail: string }> {
  passwordChangesInFlight += 1
  try {
    const res = await fetchWithAuth(`${BASE_URL}/auth/users/me/change-password/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        oldPassword === null
          ? { new_password: newPassword }
          : { current_password: oldPassword, new_password: newPassword },
      ),
    })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
    if (typeof body.access === 'string') saveTokens(body.access)
    await rewrapVault(newPassword).catch(() => {})
    return { detail: typeof body.detail === 'string' ? body.detail : '' }
  } finally {
    passwordChangesInFlight -= 1
  }
}

/**
 * Records that the signed-in user accepts the Términos and the Política de
 * privacidad (`AcceptTermsPage`, the screen an account without an acceptance
 * gets). Without a connection the request is queued and answered as accepted,
 * so the user goes on working and the server records it when the queue is
 * replayed. Either way the saved `/auth/users/me/` stops saying it is required,
 * so a later cold start offline does not ask again.
 */
export async function acceptTerms(): Promise<void> {
  const res = await fetchWithAuth(ACCEPT_TERMS_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accept_terms: true }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body))
  await cacheMerge('/api/v1/auth/users/me/', { terms_acceptance_required: false })
}

/**
 * `wipe`: "Cerrar y borrar este dispositivo", for a shared device. Without it a password
 * session is sealed on the device instead of ended, so the same account can sign back in
 * without a connection (`lib/offlineVault.ts`): the refresh token stays valid and the
 * offline data, the saved plan and the weather stay for that account.
 */
export async function logoutUser({ wipe = false } = {}): Promise<void> {
  const refresh = getToken('tc_refresh')
  const access = getToken('tc_access')
  // A sealed session keeps its refresh cookie alive, or there would be nothing to come back
  // to offline; "Cerrar y borrar este dispositivo" (`wipe`) revokes it.
  if (!wipe && refresh && access && (await sealSession({ access, refresh }))) {
    clearTokens({ keepAccountCache: true })
    return
  }
  dropVault()
  if (refresh) {
    await fetch(`${BASE_URL}/auth/logout/`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...AUTH_HEADER, ...getAuthHeader() },
      body: refreshBody(refresh),
    }).catch(() => {})
  }
  clearTokens()
  // The offline database holds this tenant's records, the outbox and the
  // last_sync marker: the next person to log in here must start from nothing.
  await clearLocalData().catch((err) => {
    console.error('[TerraCore] could not clear the offline data on logout:', err)
  })
}
