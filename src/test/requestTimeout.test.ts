import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import {
  fetchWithAuth,
  LONG_REQUEST_TIMEOUT_MS,
  REQUEST_TIMEOUT_MESSAGE,
  REQUEST_TIMEOUT_MS,
  RequestTimeoutError,
} from '@/services/auth'
import { db } from '@/lib/db'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

/** A server that never answers; it only gives up when the request is aborted. */
function hangingFetch() {
  return vi.fn(
    (_url: RequestInfo | URL, init: RequestInit = {}) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () =>
          reject(new DOMException('The operation was aborted.', 'AbortError')),
        )
      }),
  )
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.useFakeTimers()
  localStorage.setItem('tc_access', 'tok')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('request timeout', () => {
  it('gives up on a request with no answer and says what happened', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const pending = fetchWithAuth('/api/v1/accounts/users/', { method: 'POST', body: '{}' })
    const outcome = expect(pending).rejects.toThrow(REQUEST_TIMEOUT_MESSAGE)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await outcome
  })

  it('does not queue a write that timed out: the server may already have it', async () => {
    vi.stubGlobal('fetch', hangingFetch())
    const pending = fetchWithAuth('/api/v1/auth/users/', { method: 'POST', body: '{}' })
    const outcome = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError)
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS)
    await outcome
    expect(await fake.pending_actions.count()).toBe(0)
  })

  it('lets an import take longer than an ordinary request', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)
    let settled = false
    const pending = fetchWithAuth('/api/v1/animals/import/', { method: 'POST', body: '{}' })
    pending.catch(() => undefined).finally(() => (settled = true))

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1)
    expect(settled).toBe(false)

    const outcome = expect(pending).rejects.toBeInstanceOf(RequestTimeoutError)
    await vi.advanceTimersByTimeAsync(LONG_REQUEST_TIMEOUT_MS)
    await outcome
  })

  it('leaves an answer that arrives in time alone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    )
    const res = await fetchWithAuth('/api/v1/sync/', { method: 'POST', body: '{}' })
    expect(res.status).toBe(200)
  })
})
