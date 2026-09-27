import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { fetchWithAuth } from '@/services/auth'
import { useNotifications, type AppNotification } from '@/hooks/useNotifications'

vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn() }))

function makeNotif(overrides: Partial<AppNotification>): AppNotification {
  return {
    id: 'n1',
    type: 'animal_updated',
    message: 'mensaje',
    read: false,
    created_at: '2026-01-01T00:00:00Z',
    actor: null,
    metadata: {},
    ...overrides,
  }
}

describe('useNotifications.deleteNotification', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockReset()
  })

  it('removes the row optimistically and calls DELETE on the notification', async () => {
    const initial = [makeNotif({ id: 'n1', read: false }), makeNotif({ id: 'n2', read: true })]
    vi.mocked(fetchWithAuth).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: initial, unread_count: 1 }),
    } as Response)
    vi.mocked(fetchWithAuth).mockResolvedValueOnce({ ok: true, status: 204 } as Response)

    const { result } = renderHook(() => useNotifications())
    await waitFor(() => expect(result.current.notifications).toHaveLength(2))

    await act(async () => {
      await result.current.deleteNotification('n1')
    })

    expect(result.current.notifications.map((n) => n.id)).toEqual(['n2'])
    expect(result.current.unreadCount).toBe(0)
    expect(fetchWithAuth).toHaveBeenLastCalledWith('/api/v1/notifications/n1/', {
      method: 'DELETE',
    })
  })

  it('rolls back and rethrows when the server rejects the delete', async () => {
    const initial = [makeNotif({ id: 'n1', read: false })]
    vi.mocked(fetchWithAuth).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: initial, unread_count: 1 }),
    } as Response)
    vi.mocked(fetchWithAuth).mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'No encontrado.' }),
    } as Response)
    // refetch triggered by the rollback
    vi.mocked(fetchWithAuth).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: initial, unread_count: 1 }),
    } as Response)

    const { result } = renderHook(() => useNotifications())
    await waitFor(() => expect(result.current.notifications).toHaveLength(1))

    await expect(
      act(async () => {
        await result.current.deleteNotification('n1')
      }),
    ).rejects.toThrow('No encontrado.')

    await waitFor(() => expect(result.current.notifications).toHaveLength(1))
    expect(result.current.notifications[0].id).toBe('n1')
  })
})
