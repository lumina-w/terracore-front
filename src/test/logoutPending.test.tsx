import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
const logout = vi.hoisted(() => vi.fn())
vi.mock('@/context/auth-context', () => ({ useAuth: () => ({ logout }) }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => new Response('{}', { status: 200 })),
}))

import { db } from '@/lib/db'
import { useNavSession } from '@/components/layout/useNavSession'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

beforeEach(() => {
  resetFakeDb(fake)
  logout.mockReset()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true })
})
afterEach(() => vi.restoreAllMocks())

describe('signing out with work that has not synced', () => {
  it('goes straight out when nothing is waiting', async () => {
    const { result } = renderHook(() => useNavSession())

    await act(async () => {
      await result.current.requestLogout()
    })

    expect(result.current.confirmLogout).toBe(false)
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('asks first when records wait in the outbox', async () => {
    await fake.outbox.add({ model: 'crops', record_id: 'c-1', operation: 'create', payload: {} })
    const { result } = renderHook(() => useNavSession())

    await act(async () => {
      await result.current.requestLogout()
    })

    expect(result.current.confirmLogout).toBe(true)
    expect(logout).not.toHaveBeenCalled()
  })

  it('asks first when only deferred actions wait (an invitation, a profile edit...)', async () => {
    await fake.pending_actions.add({ method: 'POST', url: '/api/v1/auth/users/', label: 'Invitar' })
    const { result } = renderHook(() => useNavSession())

    await act(async () => {
      await result.current.requestLogout()
    })

    expect(result.current.confirmLogout).toBe(true)
    expect(logout).not.toHaveBeenCalled()
  })

  it('asks first, as before, when there is no connection', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { result } = renderHook(() => useNavSession())

    await act(async () => {
      await result.current.requestLogout()
    })

    expect(result.current.confirmLogout).toBe(true)
  })
})
