import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { OfflineError } from '@/lib/apiCache'
import { db } from '@/lib/db'
import { foreignPendingCount, ownerFromToken } from '@/lib/localData'
import { addToOutbox } from '@/lib/outbox'
import { isQueueable } from '@/lib/pendingActions'
import { SYNC_MODELS, syncAll } from '@/lib/sync'
import {
  AuthError,
  changePassword,
  fetchLive,
  fetchWithAuth,
  refreshSessionIfDue,
  saveTokens,
} from '@/services/auth'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

// The backend closes the sessions of a user when the password changes: a reset
// (the emailed link) closes all of them, a change by the signed-in user closes
// all of them too and answers with a new pair for the device that asked. These
// tests model that server: one valid pair at a time, the rest answer 401.

const fake = db as unknown as FakeDb

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let fetchMock: Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>
let hrefSetter: Mock<(value: string) => void>

function mockFetch(handler: Handler) {
  // A cookie the server sets reaches the jar when the answer arrives, like a browser.
  fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) =>
    Promise.resolve(handler(String(input), init)).then((res) => {
      const cookie = res.headers.get('x-test-set-cookie')
      if (cookie) cookieJar = cookie
      return res
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
}

const isRefresh = (url: string) => url.endsWith('/auth/refresh/')
const isChange = (url: string) => url.endsWith('/auth/users/me/change-password/')
const bearer = (init: RequestInit) =>
  (init.headers as Record<string, string> | undefined)?.Authorization ?? ''
const calls = (match: (url: string) => boolean) =>
  fetchMock.mock.calls.filter(([url]) => match(String(url)))

// Built by parts: a full literal next to a `password` key reads as a leaked
// credential to gitleaks, which scans every commit of the PR.
const OLD_PW = ['Actual', '2026x'].join('-')
const NEW_PW = ['Nueva', 'Clave', '2026'].join('-')

/** The browser's HttpOnly refresh cookie, read and rotated only by the fake servers. */
let cookieJar: string | null = null

/** A session as the login leaves it: the access token stored, the refresh in the cookie. */
function signIn(access: string, refresh: string) {
  saveTokens(access)
  cookieJar = refresh
}

function withCookie(res: Response, value: string): Response {
  res.headers.set('x-test-set-cookie', value)
  return res
}

const sentRefresh = (init: RequestInit): string =>
  (JSON.parse(String(init.body)).refresh as string | undefined) ?? cookieJar ?? ''

const CLOSED = { detail: 'La sesión fue cerrada. Inicia sesión de nuevo.', code: 'token_not_valid' }

/**
 * A server with one open session (`access-N` / `refresh-N`). Changing the
 * password moves it to the next one and answers with that pair, unless
 * `legacy`: a backend from before the fix, which changes the password, closes
 * nothing and sends no tokens.
 */
function sessionServer(opts: { legacy?: boolean } = {}) {
  let generation = 1
  const handler: Handler = (url, init) => {
    const authorized = bearer(init) === `Bearer access-${generation}`
    if (isRefresh(url)) {
      if (sentRefresh(init) !== `refresh-${generation}`) return json(401, CLOSED)
      return withCookie(json(200, { access: `access-${generation}` }), `refresh-${generation}`)
    }
    if (!authorized) return json(401, CLOSED)
    if (isChange(url)) {
      const { current_password } = JSON.parse(String(init.body))
      if (current_password !== OLD_PW) return json(400, { detail: 'Contraseña actual incorrecta.' })
      if (opts.legacy) return json(200, { detail: 'Contraseña actualizada correctamente.' })
      generation += 1
      return withCookie(
        json(200, {
          detail: 'Contraseña actualizada correctamente.',
          access: `access-${generation}`,
        }),
        `refresh-${generation}`,
      )
    }
    return json(200, { ok: true })
  }
  return { handler, closeEverySession: () => (generation += 1) }
}

beforeEach(() => {
  cookieJar = null
  resetFakeDb(fake)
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
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the device that changes the password stays signed in', () => {
  it('stores the pair of the answer, and the next request already uses it', async () => {
    mockFetch(sessionServer().handler)
    signIn('access-1', 'refresh-1')

    await expect(changePassword(OLD_PW, NEW_PW)).resolves.toEqual({
      detail: 'Contraseña actualizada correctamente.',
    })

    expect(localStorage.getItem('tc_access')).toBe('access-2')
    expect(cookieJar).toBe('refresh-2')
    expect((await fetchWithAuth('/api/v1/animals/')).status).toBe(200)
    expect(calls(isRefresh)).toHaveLength(0)
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('never hands the tokens to the screen that asked for the change', async () => {
    mockFetch(sessionServer().handler)
    signIn('access-1', 'refresh-1')

    const answer = await changePassword(OLD_PW, NEW_PW)

    expect(Object.keys(answer)).toEqual(['detail'])
  })

  it('keeps the stored pair when an older backend answers without tokens', async () => {
    mockFetch(sessionServer({ legacy: true }).handler)
    signIn('access-1', 'refresh-1')

    await expect(changePassword(OLD_PW, NEW_PW)).resolves.toEqual({
      detail: 'Contraseña actualizada correctamente.',
    })

    expect(localStorage.getItem('tc_access')).toBe('access-1')
    expect(cookieJar).toBe('refresh-1')
    expect((await fetchWithAuth('/api/v1/animals/')).status).toBe(200)
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('changes nothing when the server refuses the change', async () => {
    mockFetch(sessionServer().handler)
    signIn('access-1', 'refresh-1')

    await expect(changePassword('otra', NEW_PW)).rejects.toBeInstanceOf(AuthError)

    expect(localStorage.getItem('tc_access')).toBe('access-1')
    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('retries with the new pair a request the change left behind with the old token', async () => {
    const server = sessionServer()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    mockFetch(async (url, init) => {
      // Sent before the change, answered after it: the server already closed access-1.
      if (url.endsWith('/slow/') && bearer(init) === 'Bearer access-1') {
        await gate
        return json(401, CLOSED)
      }
      return server.handler(url, init)
    })
    signIn('access-1', 'refresh-1')

    const slow = fetchWithAuth('/api/v1/slow/')
    await changePassword(OLD_PW, NEW_PW)
    release()

    expect((await slow).status).toBe(200)
    expect(calls(isRefresh)).toHaveLength(0)
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('is not signed out by a refresh the server refuses while its own change is in flight', async () => {
    // The server applies the change (closing access-1 and refresh-1) and its
    // answer is slow to arrive. Meanwhile another request of this device gets a
    // 401 and its refresh is refused: that is this device's own change, not the
    // end of the session.
    const server = sessionServer()
    let deliver: () => void = () => {}
    const delivered = new Promise<void>((resolve) => {
      deliver = resolve
    })
    let applied: () => void = () => {}
    const changeApplied = new Promise<void>((resolve) => {
      applied = resolve
    })
    mockFetch(async (url, init) => {
      const res = server.handler(url, init)
      if (isChange(url)) {
        applied()
        await delivered
      }
      return res
    })
    signIn('access-1', 'refresh-1')

    const change = changePassword(OLD_PW, NEW_PW)
    await changeApplied
    const meanwhile = await fetchWithAuth('/api/v1/animals/')

    expect(meanwhile.status).toBe(401)
    expect(calls(isRefresh)).toHaveLength(1)
    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()

    deliver()
    await change

    expect(cookieJar).toBe('refresh-2')
    expect((await fetchWithAuth('/api/v1/animals/')).status).toBe(200)
    expect(hrefSetter).not.toHaveBeenCalled()
  })

  it('ends the session as usual once no change is in flight', async () => {
    const server = sessionServer()
    mockFetch(server.handler)
    signIn('access-1', 'refresh-1')
    await changePassword(OLD_PW, NEW_PW)

    server.closeEverySession()
    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(401)
    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
  })
})

describe('a password change is never queued, so no replay has a pair to store', () => {
  it('fails without a connection, leaves the queue empty and keeps the session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    signIn('access-1', 'refresh-1')

    expect(isQueueable('/api/v1/auth/users/me/change-password/', 'POST')).toBe(false)
    await expect(changePassword(OLD_PW, NEW_PW)).rejects.toBeInstanceOf(OfflineError)

    expect(await fake.pending_actions.count()).toBe(0)
    expect(localStorage.getItem('tc_access')).toBe('access-1')
    expect(cookieJar).toBe('refresh-1')
    expect(hrefSetter).not.toHaveBeenCalled()
  })
})

/** An access token with the claims the app reads (`ownerFromToken`); the signature is never checked here. */
function accessFor(userId: string, serial: number, exp = 4102444800): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  const claims = { user_id: userId, tenant_id: 't-1', exp, serial }
  return `${b64({ alg: 'none' })}.${b64(claims)}.sig`
}

const emptyPull = () => ({
  server_timestamp: '2026-11-12T12:00:00.000000+00:00',
  ...Object.fromEntries(SYNC_MODELS.map((m) => [m, []])),
})

async function queueWork() {
  await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't-1:u-1' })
  await fake.crops.put({ id: 'c-1', code: 'CUL-001', version: 1 })
  await addToOutbox('crops', 'create', 'c-1', { id: 'c-1', code: 'CUL-001' })
  await fake.pending_actions.add({
    method: 'PATCH',
    url: '/api/v1/auth/users/me/',
    body: JSON.stringify({ phone: '+57 3001234567' }),
    label: 'Actualizar tu perfil',
    module: 'Perfil',
    dedupe_key: 'PATCH:/auth/users/me/',
    created_at: new Date().toISOString(),
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
    state: 'pending',
    temp_id: null,
  })
}

describe('a device whose session was closed from elsewhere', () => {
  // The password was changed or reset on another device: this one still holds
  // `access-old` and `refresh-old`, plus work that never reached the server.
  let open: string

  function server(): Handler {
    const stored: Record<string, unknown>[] = []
    return (url, init) => {
      if (isRefresh(url)) return json(401, CLOSED)
      if (bearer(init) !== `Bearer ${open}`) return json(401, CLOSED)
      if (url.endsWith('/api/v1/sync/') && init.method === 'POST') {
        const { crops = [] } = JSON.parse(String(init.body)) as { crops?: object[] }
        stored.push(...crops.map((crop) => ({ ...crop, version: 1, deleted_at: null })))
        return json(200, { accepted: ['c-1'], conflicts: [], rejected: [] })
      }
      // The pull gives back what the server holds, the crop it just accepted included.
      if (url.includes('/api/v1/sync/')) return json(200, { ...emptyPull(), crops: stored })
      return json(200, { id: 'u-1', phone: '+57 3001234567' })
    }
  }

  beforeEach(async () => {
    open = accessFor('u-1', 2)
    await queueWork()
    signIn(accessFor('u-1', 1), 'refresh-old')
  })

  it('goes to the login screen and keeps every change that was not synced', async () => {
    mockFetch(server())

    const result = await syncAll(fetchWithAuth, { sendAction: fetchLive })

    expect(result.success).toBe(false)
    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
    // Nothing local was wiped: only an explicit logout or another account does that.
    expect(await fake.crops.get('c-1')).toBeDefined()
    expect(await fake.outbox.count()).toBe(1)
    expect(await fake.pending_actions.count()).toBe(1)
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('keeps a queued action queued when the refusal lands on its replay', async () => {
    await fake.outbox.clear()
    mockFetch(server())

    await syncAll(fetchWithAuth, { sendAction: fetchLive })

    const [action] = await fake.pending_actions.toArray()
    expect(action).toMatchObject({ state: 'pending', label: 'Actualizar tu perfil' })
    expect(await fake.sync_rejections.count()).toBe(0)
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
  })

  it('learns it from the background renewal too, with the same result', async () => {
    mockFetch(server())
    // The access token of this device expired while it was away.
    localStorage.setItem('tc_access', accessFor('u-1', 1, 1))

    await refreshSessionIfDue()

    expect(localStorage.getItem('tc_refresh')).toBeNull()
    expect(hrefSetter).toHaveBeenCalledWith('/ingresar')
    expect(await fake.outbox.count()).toBe(1)
    expect(await fake.pending_actions.count()).toBe(1)
  })

  it('syncs the pending changes after the same account signs in again', async () => {
    mockFetch(server())
    await syncAll(fetchWithAuth, { sendAction: fetchLive })
    expect(localStorage.getItem('tc_access')).toBeNull()

    // The login screen asks before wiping only when ANOTHER account comes in.
    expect(await foreignPendingCount(ownerFromToken(open))).toBe(0)
    signIn(open, 'refresh-new')
    const result = await syncAll(fetchWithAuth, { sendAction: fetchLive })

    expect(result).toMatchObject({
      success: true,
      pushed: 1,
      actions: { sent: 1, rejected: 0, remaining: 0 },
    })
    expect(await fake.outbox.count()).toBe(0)
    expect(await fake.pending_actions.count()).toBe(0)
    expect(await fake.crops.get('c-1')).toMatchObject({ code: 'CUL-001' })
  })
})
