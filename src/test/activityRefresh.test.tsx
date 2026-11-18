import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { RecentActivity } from '@/components/dashboard/RecentActivity'
import { announceActivity } from '@/lib/activity'

function feed(messages: string[], extra: Record<string, unknown>[] = []) {
  return {
    ok: true,
    json: async () => ({
      count: messages.length,
      notifications: messages.map((message, i) => ({
        id: `n${i}`,
        type: 'crop_created',
        message,
        read: true,
        created_at: new Date().toISOString(),
        actor: 'Ana',
        metadata: {},
        ...(extra[i] ?? {}),
      })),
    }),
  }
}

describe('RecentActivity', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchWithAuth.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  async function flush() {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
  }

  it('loads the global feed and shows your own entry', async () => {
    fetchWithAuth.mockResolvedValue(feed(['Ana creó el cultivo C-1']))
    render(<RecentActivity />)
    await flush()
    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/notifications/?global=true')
    expect(screen.getByText('Ana creó el cultivo C-1')).toBeInTheDocument()
  })

  it('shows the error, not the empty feed, when the server refuses the request', async () => {
    fetchWithAuth.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    render(<RecentActivity />)
    await flush()
    expect(screen.getByText('Error al cargar actividad.')).toBeInTheDocument()
    expect(
      screen.queryByText(/Sin actividad registrada|Registro de las últimas acciones/),
    ).toBeNull()
  })

  it('reloads after an action without reloading the page', async () => {
    fetchWithAuth.mockResolvedValueOnce(feed(['Primera']))
    render(<RecentActivity />)
    await flush()
    expect(screen.queryByText('Segunda')).toBeNull()

    fetchWithAuth.mockResolvedValue(feed(['Segunda', 'Primera']))
    act(() => announceActivity())
    await flush()
    expect(screen.getByText('Segunda')).toBeInTheDocument()
    expect(fetchWithAuth).toHaveBeenCalledTimes(2)
  })

  it('reloads when the connection comes back', async () => {
    fetchWithAuth.mockResolvedValue(feed(['Primera']))
    render(<RecentActivity />)
    await flush()
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await flush()
    expect(fetchWithAuth).toHaveBeenCalledTimes(2)
  })

  it('coalesces a burst of actions into one request', async () => {
    fetchWithAuth.mockResolvedValue(feed(['Primera']))
    render(<RecentActivity />)
    await flush()
    act(() => {
      announceActivity()
      announceActivity()
      announceActivity()
    })
    await flush()
    expect(fetchWithAuth).toHaveBeenCalledTimes(2)
  })

  it('shows "N registros" for a grouped entry with an empty message', async () => {
    fetchWithAuth.mockResolvedValue(
      feed([''], [{ type: 'animal_created', metadata: { agrupado: true, cantidad: 4 } }]),
    )
    render(<RecentActivity />)
    await flush()
    expect(screen.getAllByText(/4 registros/).length).toBeGreaterThan(0)
  })
})
