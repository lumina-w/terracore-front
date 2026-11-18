import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))
vi.mock('@/hooks/useActivityRefresh', () => ({ useActivityRefresh: () => {} }))
vi.mock('@/hooks/useDataSynced', () => ({ useDataSynced: () => {} }))

import { fetchWithAuth } from '@/services/auth'
import { useNotifications } from '@/hooks/useNotifications'
import { announceNotificationsRead } from '@/features/notifications/notificationTypes'

const NOTIFS = [
  { id: 'n1', type: 'supply_updated', read: false, created_at: '2026-11-13T10:00:00Z' },
  { id: 'n2', type: 'stock_low', read: false, created_at: '2026-11-13T09:00:00Z' },
]

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(
    async () => new Response(JSON.stringify({ results: NOTIFS, unread_count: 2 }), { status: 200 }),
  )
})

describe('unread notifications update everywhere at once', () => {
  it('a read made in another list lowers this one without a reload', async () => {
    const { result } = renderHook(() => useNotifications())
    await waitFor(() => expect(result.current.unreadCount).toBe(2))

    act(() => announceNotificationsRead(['n1']))
    expect(result.current.unreadCount).toBe(1)
    expect(result.current.notifications.find((n) => n.id === 'n1')?.read).toBe(true)

    act(() => announceNotificationsRead())
    expect(result.current.unreadCount).toBe(0)
  })

  it('marking read in one bell updates the other one', async () => {
    const a = renderHook(() => useNotifications())
    const b = renderHook(() => useNotifications())
    await waitFor(() => expect(b.result.current.unreadCount).toBe(2))

    await act(() => a.result.current.markRead(['n2']))
    expect(b.result.current.unreadCount).toBe(1)
  })
})
