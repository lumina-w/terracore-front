import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { isQueueable, processPendingActions } from '@/lib/pendingActions'
import {
  ACCEPT_TERMS_DEDUPE,
  ACCEPT_TERMS_PATH,
  acceptanceQueued,
  meRequiresTerms,
} from '@/lib/terms'
import { AuthError, acceptTerms, fetchLive, registerUser, saveTokens } from '@/services/auth'
import { resetFakeDb, type FakeDb } from './fakeDexie'

// The backend stores when each account accepted the Términos and the Política de
// privacidad. The signup sends the checkbox, and an account without an acceptance
// (older than the rule, or invited) records it through `acceptTerms()`, which must
// also work with no connection.

const fake = db as unknown as FakeDb
const ME = '/api/v1/auth/users/me/'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let fetchMock: Mock<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>

function mockFetch(handler: (url: string, init: RequestInit) => Response) {
  fetchMock = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) =>
    Promise.resolve(handler(String(input), init)),
  )
  vi.stubGlobal('fetch', fetchMock)
}

function goOffline() {
  fetchMock = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
  vi.stubGlobal('fetch', fetchMock)
}

const callsTo = (suffix: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(suffix))
const bodyOf = (call: [RequestInfo | URL, RequestInit?]) => JSON.parse(String(call[1]?.body))

/** What `fetchWithAuth` keeps of the last `/auth/users/me/` it read. */
async function saveMe(me: Record<string, unknown>) {
  await fake.api_cache.put({ key: ME, body: JSON.stringify(me), cached_at: 'then' })
}
async function savedMe(): Promise<Record<string, unknown>> {
  const row = (await fake.api_cache.get(ME)) as { body: string }
  return JSON.parse(row.body)
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  saveTokens('access-1', 'refresh-1')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('email signup', () => {
  const signup = (acceptTermsFlag?: boolean) =>
    registerUser(
      'Ana Ruiz',
      'ana@finca.co',
      'pw',
      'Finca',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      ...(acceptTermsFlag === undefined ? [] : [acceptTermsFlag]),
    )

  it('sends the acceptance of the checkbox with the account', async () => {
    mockFetch(() => json(201, { detail: 'ok' }))

    await signup(true)

    expect(bodyOf(callsTo('/auth/register/')[0])).toMatchObject({
      email: 'ana@finca.co',
      accept_terms: true,
    })
  })

  it('never claims an acceptance the caller did not pass', async () => {
    mockFetch(() => json(201, { detail: 'ok' }))

    await signup()

    expect(bodyOf(callsTo('/auth/register/')[0]).accept_terms).toBe(false)
  })

  it('shows the backend refusal when the acceptance is missing', async () => {
    mockFetch(() =>
      json(400, {
        detail: 'Hay errores en los campos enviados.',
        errors: {
          accept_terms: [
            'Debes aceptar los Términos, la Política de privacidad y la Política de Habeas Data.',
          ],
        },
      }),
    )

    await expect(signup(false)).rejects.toMatchObject({
      message:
        'Debes aceptar los Términos, la Política de privacidad y la Política de Habeas Data.',
      fields: {
        accept_terms:
          'Debes aceptar los Términos, la Política de privacidad y la Política de Habeas Data.',
      },
    })
  })
})

describe('what `/auth/users/me/` says', () => {
  it('asks only on an explicit true', () => {
    expect(meRequiresTerms({ terms_acceptance_required: true })).toBe(true)
    expect(meRequiresTerms({ terms_acceptance_required: false })).toBe(false)
  })

  it('never asks when the field is not there: an older backend, or a `/me` saved before it', () => {
    expect(meRequiresTerms({ id: 'u-1', must_change_password: false })).toBe(false)
    expect(meRequiresTerms({ terms_acceptance_required: null })).toBe(false)
    expect(meRequiresTerms({ terms_acceptance_required: 'true' })).toBe(false)
    expect(meRequiresTerms(null)).toBe(false)
    expect(meRequiresTerms(undefined)).toBe(false)
  })
})

describe('accepting with a connection', () => {
  it('records it on the server and the saved `/me` stops asking', async () => {
    await saveMe({ id: 'u-1', terms_acceptance_required: true })
    mockFetch(() => json(200, { detail: 'ok', terms_acceptance_required: false }))

    await acceptTerms()

    const [call] = callsTo(ACCEPT_TERMS_PATH)
    expect(call[1]?.method).toBe('POST')
    expect(bodyOf(call)).toEqual({ accept_terms: true })
    expect((call[1]?.headers as Record<string, string>).Authorization).toBe('Bearer access-1')
    expect(await savedMe()).toMatchObject({ id: 'u-1', terms_acceptance_required: false })
    expect(await fake.pending_actions.count()).toBe(0)
  })

  it('reports a refusal and leaves everything as it was', async () => {
    await saveMe({ id: 'u-1', terms_acceptance_required: true })
    mockFetch(() => json(500, {}))

    await expect(acceptTerms()).rejects.toBeInstanceOf(AuthError)

    expect((await savedMe()).terms_acceptance_required).toBe(true)
    expect(await fake.pending_actions.count()).toBe(0)
  })
})

describe('accepting without a connection', () => {
  it('is a queued write, so the user is never locked out offline', () => {
    expect(isQueueable(ACCEPT_TERMS_PATH, 'POST')).toBe(true)
  })

  it('queues the acceptance, lets the user go on and the saved `/me` stops asking', async () => {
    await saveMe({ id: 'u-1', terms_acceptance_required: true })
    goOffline()

    await expect(acceptTerms()).resolves.toBeUndefined()

    const [action] = await fake.pending_actions.toArray()
    expect(action).toMatchObject({
      method: 'POST',
      url: ACCEPT_TERMS_PATH,
      dedupe_key: ACCEPT_TERMS_DEDUPE,
      state: 'pending',
      module: 'Perfil',
    })
    expect(JSON.parse(String(action.body))).toEqual({ accept_terms: true })
    expect((await savedMe()).terms_acceptance_required).toBe(false)
    expect(await acceptanceQueued()).toBe(true)
  })

  it('keeps one action however many times it is accepted', async () => {
    goOffline()

    await acceptTerms()
    await acceptTerms()

    expect(await fake.pending_actions.count()).toBe(1)
  })

  it('is recorded by the server when the queue is replayed', async () => {
    goOffline()
    await acceptTerms()
    // Back online, a fresh `/me` read before the replay still said "required"
    // and was saved over the optimistic patch.
    await saveMe({ id: 'u-1', terms_acceptance_required: true })
    mockFetch(() => json(200, { detail: 'ok', terms_acceptance_required: false }))

    const result = await processPendingActions(fetchLive)

    expect(result).toMatchObject({ sent: 1, rejected: 0, remaining: 0 })
    expect(bodyOf(callsTo(ACCEPT_TERMS_PATH)[0])).toEqual({ accept_terms: true })
    expect(await acceptanceQueued()).toBe(false)
    expect((await savedMe()).terms_acceptance_required).toBe(false)
  })

  it('stays queued when the replay finds the session closed, and is not lost', async () => {
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      set href(_value: string) {},
    } as unknown as Location)
    goOffline()
    await acceptTerms()
    mockFetch(() => json(401, { detail: 'La sesión fue cerrada.', code: 'token_not_valid' }))

    const result = await processPendingActions(fetchLive)

    expect(result).toMatchObject({ sent: 0, rejected: 0, remaining: 1 })
    expect(await acceptanceQueued()).toBe(true)
    expect(await fake.sync_rejections.count()).toBe(0)
  })
})
