import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
const online = vi.hoisted(() => ({ value: true }))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => online.value }))
const syncAll = vi.hoisted(() => vi.fn())
vi.mock('@/lib/sync', () => ({ syncAll }))
const warm = vi.hoisted(() => vi.fn())
vi.mock('@/lib/warmCache', () => ({ warmApiCache: warm }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchLive: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { db } from '@/lib/db'
import { fetchLive, fetchWithAuth } from '@/services/auth'
import { useSync } from '@/hooks/useSync'
import { DATA_SYNCED, PENDING_ACTIONS_CHANGED } from '@/lib/pendingActions'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const OK = { success: true as const, pushed: 0, conflicts: 0, rejected: 0, pulled: {}, removed: 0 }

beforeEach(() => {
  resetFakeDb(fake)
  online.value = true
  syncAll.mockReset().mockResolvedValue(OK)
  warm.mockReset()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})
afterEach(() => vi.restoreAllMocks())

describe('useSync', () => {
  it('syncs on mount with the queue sender and warms the saved answers afterwards', async () => {
    renderHook(() => useSync())

    await waitFor(() => expect(syncAll).toHaveBeenCalledTimes(1))
    expect(syncAll).toHaveBeenCalledWith(fetchWithAuth, { sendAction: fetchLive })
    await waitFor(() => expect(warm).toHaveBeenCalled())
  })

  it('counts the outbox and the deferred actions together, live', async () => {
    const { result } = renderHook(() => useSync())
    await waitFor(() => expect(syncAll).toHaveBeenCalled())
    expect(result.current.pendingCount).toBe(0)

    await act(async () => {
      await fake.outbox.add({ model: 'crops', record_id: 'c', operation: 'create', payload: {} })
      await fake.pending_actions.add({ method: 'POST', url: '/api/v1/x/' })
      await fake.pending_actions.add({ method: 'PATCH', url: '/api/v1/y/' })
    })

    await waitFor(() => expect(result.current.pendingCount).toBe(3))
  })

  it('does not sync without a connection', async () => {
    online.value = false
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { result } = renderHook(() => useSync())

    await act(async () => {
      await result.current.sync()
    })

    expect(syncAll).not.toHaveBeenCalled()
    expect(result.current.isOnline).toBe(false)
  })

  it('tells the screens to reload when the server accepted records or actions', async () => {
    const synced = vi.fn()
    window.addEventListener(DATA_SYNCED, synced)
    syncAll.mockResolvedValue({ ...OK, pushed: 2 })

    renderHook(() => useSync())

    await waitFor(() => expect(synced).toHaveBeenCalled())
    window.removeEventListener(DATA_SYNCED, synced)
  })

  it('tells the screens to reload when the facilities the user may see changed', async () => {
    const synced = vi.fn()
    window.addEventListener(DATA_SYNCED, synced)
    syncAll.mockResolvedValue({ ...OK, scopeChanged: true })

    renderHook(() => useSync())

    await waitFor(() => expect(synced).toHaveBeenCalled())
    window.removeEventListener(DATA_SYNCED, synced)
  })

  it('stays quiet when nothing was accepted', async () => {
    const synced = vi.fn()
    window.addEventListener(DATA_SYNCED, synced)

    renderHook(() => useSync())
    await waitFor(() => expect(syncAll).toHaveBeenCalled())
    await waitFor(() => expect(warm).toHaveBeenCalled())

    expect(synced).not.toHaveBeenCalled()
    window.removeEventListener(DATA_SYNCED, synced)
  })

  it('reports a failed sync and keeps the last error visible', async () => {
    syncAll.mockResolvedValue({ success: false, error: 'pull failed: 500' })

    const { result } = renderHook(() => useSync())

    await waitFor(() => expect(result.current.lastError).toBe('pull failed: 500'))
    expect(warm).not.toHaveBeenCalled()
  })

  it('says when the server held the push because the account is read-only', async () => {
    syncAll.mockResolvedValue({ ...OK, readOnly: true })

    const { result } = renderHook(() => useSync())

    await waitFor(() => expect(result.current.readOnly).toBe(true))
    expect(result.current.lastError).toBeNull()
  })

  it('syncs right away when an action is queued while there is a connection', async () => {
    const { result } = renderHook(() => useSync())
    await waitFor(() => expect(syncAll).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.isSyncing).toBe(false))

    await act(async () => {
      window.dispatchEvent(new Event(PENDING_ACTIONS_CHANGED))
    })

    await waitFor(() => expect(syncAll).toHaveBeenCalledTimes(2))
  })

  it('brings the actions that were waiting on a backoff back when the connection returns', async () => {
    const id = await fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/x/',
      next_attempt_at: new Date(Date.now() + 600_000).toISOString(),
    })

    renderHook(() => useSync())

    await waitFor(() => expect(syncAll).toHaveBeenCalled())
    expect((await fake.pending_actions.get(id))?.next_attempt_at).toBeNull()
  })
})
