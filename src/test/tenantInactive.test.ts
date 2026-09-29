import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { clearTokens, fetchWithAuth, saveTokens } from '@/services/auth'
import {
  clearTenantInactive,
  isTenantInactive,
  isTenantInactiveBody,
  markTenantInactive,
  subscribeTenantInactive,
} from '@/lib/tenantInactive'

// What TenantMiddleware answers to a tenant with active=False.
const INACTIVE_BODY = {
  detail: 'Tu cuenta está inactiva. Activa una licencia o escríbenos para recuperar el acceso.',
  code: 'tenant_inactive',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>

let fetchMock: Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>

function mockFetch(handler: Handler) {
  fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) =>
    Promise.resolve(handler(String(input), init)),
  )
  vi.stubGlobal('fetch', fetchMock)
}

const isRefresh = (url: string) => url.endsWith('/auth/refresh/')
const refreshCalls = () => fetchMock.mock.calls.filter(([url]) => isRefresh(String(url)))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  clearTenantInactive()
  saveTokens('access-1', 'refresh-1', true)
})

afterEach(() => {
  clearTenantInactive()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('fetchWithAuth and tenant_inactive', () => {
  it('flags the account on a 403 with the tenant_inactive code', async () => {
    mockFetch(() => json(403, INACTIVE_BODY))

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(isTenantInactive()).toBe(true)
    // The caller still gets the answer, unread, to handle it as it always did.
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual(INACTIVE_BODY)
  })

  it.each([
    ['another 403 code', 403, { detail: 'No tienes permiso.', code: 'permission_denied' }],
    ['a 403 with no code', 403, { detail: 'Solo el administrador puede hacer esto.' }],
    ['a 403 with no body', 403, null],
    ['a 500 that carries the code', 500, INACTIVE_BODY],
    ['a 200 that carries the code', 200, INACTIVE_BODY],
  ])('does not flag %s', async (_label, status, body) => {
    mockFetch(() => (body === null ? new Response(null, { status }) : json(status, body)))

    await fetchWithAuth('/api/v1/animals/')

    expect(isTenantInactive()).toBe(false)
  })

  it('does not flag a 403 whose body is not JSON', async () => {
    mockFetch(() => new Response('<html>Forbidden</html>', { status: 403 }))

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(403)
    expect(isTenantInactive()).toBe(false)
  })

  it('does not break a caller whose fetch answers with a bare object', async () => {
    mockFetch(() => ({ status: 403, ok: false }) as unknown as Response)

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(403)
    expect(isTenantInactive()).toBe(false)
  })

  it('ignores the code when there is no session, so a public request never flags', async () => {
    clearTokens()
    mockFetch(() => json(403, INACTIVE_BODY))

    await fetchWithAuth('/api/v1/waitlist/')

    expect(isTenantInactive()).toBe(false)
  })

  it('does not try to refresh the session: a 403 is not an expired token', async () => {
    mockFetch(() => json(403, INACTIVE_BODY))

    await fetchWithAuth('/api/v1/animals/')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(refreshCalls()).toHaveLength(0)
    expect(localStorage.getItem('tc_refresh')).toBe('refresh-1')
  })

  it('catches the 403 that comes after a token refresh, without looping', async () => {
    let served = 0
    mockFetch((url, init) => {
      if (isRefresh(url)) return json(200, { access: 'access-2', refresh: 'refresh-2' })
      served += 1
      const bearer = (init.headers as Record<string, string>).Authorization
      return bearer === 'Bearer access-2' ? json(403, INACTIVE_BODY) : json(401, { detail: 'x' })
    })

    const res = await fetchWithAuth('/api/v1/animals/')

    expect(res.status).toBe(403)
    expect(isTenantInactive()).toBe(true)
    expect(refreshCalls()).toHaveLength(1)
    expect(served).toBe(2)
    expect(localStorage.getItem('tc_access')).toBe('access-2')
  })

  it('wakes its subscribers once for a burst of failing requests', async () => {
    mockFetch(() => json(403, INACTIVE_BODY))
    const listener = vi.fn()
    const unsubscribe = subscribeTenantInactive(listener)

    await Promise.all(
      [
        '/api/v1/animals/',
        '/api/v1/crops/',
        '/api/v1/dashboard/',
        '/api/v1/inventory/supplies/',
      ].map((url) => fetchWithAuth(url)),
    )
    await fetchWithAuth('/api/v1/production/')

    expect(isTenantInactive()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})

describe('tenantInactive store', () => {
  it('starts a clean slate when a new session is saved', () => {
    markTenantInactive()
    expect(isTenantInactive()).toBe(true)

    saveTokens('access-9', 'refresh-9', true)

    expect(isTenantInactive()).toBe(false)
  })

  it('clears when the session ends', () => {
    markTenantInactive()

    clearTokens()

    expect(isTenantInactive()).toBe(false)
  })

  it('stops calling a listener once it unsubscribes', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTenantInactive(listener)
    unsubscribe()

    markTenantInactive()

    expect(listener).not.toHaveBeenCalled()
  })

  it('reads the code only from a JSON object body', () => {
    expect(isTenantInactiveBody(INACTIVE_BODY)).toBe(true)
    expect(isTenantInactiveBody({ code: 'other' })).toBe(false)
    expect(isTenantInactiveBody({ errors: { code: 'tenant_inactive' } })).toBe(false)
    expect(isTenantInactiveBody('tenant_inactive')).toBe(false)
    expect(isTenantInactiveBody(null)).toBe(false)
    expect(isTenantInactiveBody(undefined)).toBe(false)
  })
})
