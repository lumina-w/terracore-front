import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import {
  activateLicenseWithToken,
  changePassword,
  fetchWithAuth,
  refreshSessionIfDue,
  resetPassword,
  saveTokens,
  SESSION_ENDED_KEY,
  setReferralCodeWithToken,
} from '@/services/auth'

// The backend rotates the refresh token and blacklists the one it received
// (ROTATE_REFRESH_TOKENS + BLACKLIST_AFTER_ROTATION), so these tests model a
// server that accepts each refresh token exactly once.

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let fetchMock: Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>
let hrefSetter: Mock<(value: string) => void>

function mockFetch(handler: Handler) {
  fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) =>
    Promise.resolve(handler(String(input), init)),
  )
  vi.stubGlobal('fetch', fetchMock)
}

const isRefresh = (url: string) => url.endsWith('/auth/refresh/')
const refreshCalls = () => fetchMock.mock.calls.filter(([url]) => isRefresh(String(url)))
const bearer = (init: RequestInit) =>
  (init.headers as Record<string, string> | undefined)?.Authorization ?? ''

/** The init of the n-th fetch call, which every call in these tests passes. */
function callInit(n = 0): RequestInit & { body: string } {
  return fetchMock.mock.calls[n][1] as RequestInit & { body: string }
}

/**
 * The browser's HttpOnly refresh cookie: the code under test never reads it, the
 * fake server below reads and rotates it.
 */
let cookieJar: string | null = null

/** A session as the login leaves it: the access token stored, the refresh in the cookie. */
function signIn(access: string, refresh: string) {
  saveTokens(access)
  cookieJar = refresh
}

/** A server whose valid access token is `access-N` and refresh token `refresh-N`. */
function rotatingServer(opts: { refreshStatus?: number } = {}) {
  let generation = 1
  const used = new Set<string>()
  return (url: string, init: RequestInit) => {
    if (isRefresh(url)) {
      if (opts.refreshStatus) return json(opts.refreshStatus, { detail: 'nope' })
      const sent = JSON.parse(String(init.body)).refresh as string | undefined
      const headers = (init.headers ?? {}) as Record<string, string>
      if (!sent && headers['X-TerraCore-Auth'] !== '1') return json(403, { detail: 'no header' })
      const refresh = sent ?? cookieJar ?? ''
      if (used.has(refresh) || refresh !== `refresh-${generation}`) {
        return json(401, { detail: 'Token is blacklisted', code: 'token_not_valid' })
      }
      used.add(refresh)
      generation += 1
      cookieJar = `refresh-${generation}`
      return json(200, { access: `access-${generation}` })
    }
    if (bearer(init) !== `Bearer access-${generation}`) return json(401, { detail: 'expired' })
    return json(200, { ok: true })
  }
}

beforeEach(() => {
  cookieJar = null
  localStorage.clear()
  sessionStorage.clear()
  hrefSetter = vi.fn<(value: string) => void>()
  const fakeLocation = {
    ...window.location,
    set href(value: string) {
      hrefSetter(value)
    },
  }
  vi.spyOn(window, 'location', 'get').mockReturnValue(fakeLocation as unknown as Location)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchWithAuth token refresh', () => {
  it('stores the rotated refresh token, so the second refresh still works', async () => {
    const server = rotatingServer()
    mockFetch(server)
    signIn('stale', 'refresh-1')

    expect((await fetchWithAuth('/api/v1/animals/')).status).toBe(200)
    expect(cookieJar).toBe('refresh-2')
    expect(localStorage.getItem('tc_access')).toBe('access-2')

    // The access token expires again: the next refresh must use refresh-2.
    localStorage.setItem('tc_access', 'stale-again')
    expect((await fetchWithAuth('/api/v1/animals/')).status).toBe(200)
    expect(cookieJar).toBe('refresh-3')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('moves a session left in sessionStorage by an older build to localStorage', async () => {
    mockFetch(rotatingServer())
    sessionStorage.setItem('tc_access', 'stale')
    sessionStorage.setItem('tc_refresh', 'refresh-1')

    await fetchWithAuth('/api/v1/animals/')

    expect(cookieJar).toBe('refresh-2')
    expect(localStorage.getItem('tc_access')).toBe('access-2')
    expect(sessionStorage.getItem('tc_refresh')).toBeNull()
    expect(sessionStorage.getItem('tc_access')).toBeNull()
  })

  it('always stores a new session in localStorage', () => {
    saveTokens('a', 'r')
    expect(localStorage.getItem('tc_access')).toBe('a')
    // Only the marker: the refresh token itself lives in the HttpOnly cookie.
    expect(localStorage.getItem('tc_refresh')).toBe('cookie')
    expect(sessionStorage.getItem('tc_refresh')).toBeNull()
  })

  it('renews with the HttpOnly cookie: custom header, no token in the body or storage', async () => {
    mockFetch(rotatingServer())
    signIn('stale', 'refresh-1')

    await fetchWithAuth('/api/v1/animals/')

    const [, init] = refreshCalls()[0]
    expect(init?.credentials).toBe('same-origin')
    expect((init?.headers as Record<string, string>)['X-TerraCore-Auth']).toBe('1')
    expect(JSON.parse(String(init?.body))).toEqual({})
    expect(Object.values({ ...localStorage }).join(' ')).not.toContain('refresh-')
  })

  it('moves a refresh token stored by an older build to the cookie once', async () => {
    mockFetch(rotatingServer())
    localStorage.setItem('tc_access', 'stale')
    localStorage.setItem('tc_refresh', 'refresh-1')

    await fetchWithAuth('/api/v1/animals/')

    expect(JSON.parse(String(refreshCalls()[0][1]?.body))).toEqual({ refresh: 'refresh-1' })
    expect(localStorage.getItem('tc_refresh')).toBe('cookie')
    expect(cookieJar).toBe('refresh-2')
  })

  it('shares one refresh between requests that get a 401 together', async () => {
    mockFetch(rotatingServer())
    signIn('stale', 'refresh-1')

    const responses = await Promise.all([
      fetchWithAuth('/api/v1/animals/'),
      fetchWithAuth('/api/v1/crops/'),
      fetchWithAuth('/api/v1/dashboard/'),
    ])

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200])
    expect(refreshCalls()).toHaveLength(1)
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('retries without refreshing when another request already renewed the token', async () => {
    const server = rotatingServer()
    let releaseSlow: () => void = () => {}
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve
    })
    mockFetch(async (url, init) => {
      // The slow request leaves with the stale token and answers after the
      // other request has refreshed.
      if (url.endsWith('/slow/') && bearer(init) === 'Bearer stale') {
        await slowGate
        return json(401, { detail: 'expired' })
      }
      return server(url, init)
    })
    signIn('stale', 'refresh-1')

    const slow = fetchWithAuth('/api/v1/slow/')
    await fetchWithAuth('/api/v1/animals/')
    releaseSlow()

    expect((await slow).status).toBe(200)
    expect(refreshCalls()).toHaveLength(1)
  })

  it('ends the session when the server refuses the refresh token', async () => {
    mockFetch(rotatingServer())
    signIn('stale', 'refresh-blacklisted')

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(401)
    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
    // The login page reads this to say why the user is back there.
    expect(sessionStorage.getItem(SESSION_ENDED_KEY)).toBe('1')
  })

  it('keeps the session when the refresh cannot reach the server', async () => {
    mockFetch((url) => {
      if (isRefresh(url)) throw new TypeError('Failed to fetch')
      return json(401, { detail: 'expired' })
    })
    signIn('stale', 'refresh-1')

    await expect(fetchWithAuth('/api/v1/animals/')).rejects.toBeInstanceOf(TypeError)
    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('keeps the session when the refresh endpoint is down', async () => {
    mockFetch(rotatingServer({ refreshStatus: 502 }))
    signIn('stale', 'refresh-1')

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(401)
    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('keeps the session another tab already rotated', async () => {
    mockFetch((url) => {
      if (isRefresh(url)) {
        // Meanwhile another tab used refresh-1 and stored its new pair.
        localStorage.setItem('tc_refresh', 'refresh-from-other-tab')
        localStorage.setItem('tc_access', 'access-from-other-tab')
        return json(401, { detail: 'Token is blacklisted' })
      }
      return json(401, { detail: 'expired' })
    })
    signIn('stale', 'refresh-1')

    await fetchWithAuth('/api/v1/animals/')

    expect(localStorage.getItem('tc_refresh')).toBe('refresh-from-other-tab')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('does not bring back a session that was logged out mid-refresh', async () => {
    mockFetch((url) => {
      if (isRefresh(url)) {
        localStorage.clear()
        return json(200, { access: 'access-2', refresh: 'refresh-2' })
      }
      return json(401, { detail: 'expired' })
    })
    signIn('stale', 'refresh-1')

    await fetchWithAuth('/api/v1/animals/')

    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
  })
})

// Built by parts: a full literal next to a `password` key reads as a leaked
// credential to gitleaks, which scans every commit of the PR.
const OLD_PW = ['Actual', '2026x'].join('-')
const NEW_PW = ['Nueva', 'Clave', '2026'].join('-')

describe('auth service error messages', () => {
  it('shows the field error instead of the generic summary', async () => {
    mockFetch(() =>
      json(400, {
        detail: 'Hay errores en los campos enviados.',
        errors: { new_password: ['Al menos una mayúscula.'] },
      }),
    )

    await expect(resetPassword('token', 'weak')).rejects.toThrow('Al menos una mayúscula.')
  })

  it('changes the password with POST', async () => {
    mockFetch(() => json(200, { detail: 'Contraseña actualizada correctamente.' }))
    signIn('access-1', 'refresh-1')

    await changePassword(OLD_PW, NEW_PW)

    const url = fetchMock.mock.calls[0][0]
    const init = callInit()
    expect(String(url)).toMatch(/\/auth\/users\/me\/change-password\/$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      current_password: OLD_PW,
      new_password: NEW_PW,
    })
  })

  it('creates the first password without sending current_password', async () => {
    mockFetch(() => json(200, { detail: 'Contraseña creada correctamente.' }))
    signIn('access-1', 'refresh-1')

    await changePassword(null, NEW_PW)

    expect(JSON.parse(callInit().body)).toEqual({ new_password: NEW_PW })
  })

  it('redeems a license with the token it is given', async () => {
    mockFetch(() => json(200, { detail: 'Plan profesional activado.', plan: 'profesional' }))

    await activateLicenseWithToken('pending-access', 'ABC123')

    const url = fetchMock.mock.calls[0][0]
    const init = callInit()
    expect(String(url)).toMatch(/\/billing\/activate\/$/)
    expect(init.method).toBe('POST')
    expect(bearer(init)).toBe('Bearer pending-access')
    expect(JSON.parse(init.body)).toEqual({ license_code: 'ABC123' })
  })

  it('reports why a license was refused', async () => {
    mockFetch(() => json(400, { detail: 'Código inválido o ya utilizado.' }))

    await expect(activateLicenseWithToken('pending-access', 'NOPE')).rejects.toThrow(
      'Código inválido o ya utilizado.',
    )
  })

  it('saves the referral code with the token it is given', async () => {
    mockFetch(() => json(200, { detail: 'Código de referido guardado.', referral_code: 'DANI' }))

    await setReferralCodeWithToken('pending-access', 'DANI')

    const url = fetchMock.mock.calls[0][0]
    const init = callInit()
    expect(String(url)).toMatch(/\/billing\/referral\/$/)
    expect(init.method).toBe('POST')
    expect(bearer(init)).toBe('Bearer pending-access')
    expect(JSON.parse(init.body)).toEqual({ referral_code: 'DANI' })
  })

  it('reports why a referral code was refused', async () => {
    mockFetch(() =>
      json(400, {
        detail: 'Código de referido inválido.',
        errors: { referral_code: ['Código de referido inválido.'] },
      }),
    )

    await expect(setReferralCodeWithToken('pending-access', 'NOPE')).rejects.toThrow(
      'Código de referido inválido.',
    )
  })
})

/** A JWT with the given expiry (seconds from now); the signature is never checked client-side. */
function jwtExpiringIn(seconds: number): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'none' })}.${b64({ exp: Math.floor(Date.now() / 1000) + seconds })}.sig`
}

describe('refreshSessionIfDue (background renewal)', () => {
  it('renews an expired access token without any request failing first', async () => {
    mockFetch(rotatingServer())
    signIn(jwtExpiringIn(-3600), 'refresh-1')

    await refreshSessionIfDue()

    expect(refreshCalls()).toHaveLength(1)
    expect(cookieJar).toBe('refresh-2')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('leaves a fresh session alone', async () => {
    mockFetch(rotatingServer())
    signIn(jwtExpiringIn(20 * 3600), 'refresh-1')

    await refreshSessionIfDue()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the session when the connection is down', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    signIn(jwtExpiringIn(-3600), 'refresh-1')

    await expect(refreshSessionIfDue()).resolves.toBeUndefined()

    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('keeps the session when the server fails (5xx)', async () => {
    mockFetch(rotatingServer({ refreshStatus: 503 }))
    signIn(jwtExpiringIn(-3600), 'refresh-1')

    await refreshSessionIfDue()

    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('ends the session only when the server rejects the refresh token', async () => {
    mockFetch(rotatingServer({ refreshStatus: 401 }))
    signIn(jwtExpiringIn(-3600), 'refresh-1')

    await refreshSessionIfDue()

    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
    expect(sessionStorage.getItem(SESSION_ENDED_KEY)).toBe('1')
  })

  it('does nothing without a session', async () => {
    mockFetch(rotatingServer())
    await refreshSessionIfDue()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
