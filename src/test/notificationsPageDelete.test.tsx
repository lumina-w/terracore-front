import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ tools: true }),
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'operator', isAdmin: false, canWrite: true, canDelete: false }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationsPage } from '@/features/notifications/NotificationsPage'

const listResponse = {
  results: [
    {
      id: 'n1',
      type: 'animal_updated',
      message: 'Animal actualizado',
      read: false,
      created_at: '2026-01-01T00:00:00Z',
      actor: 'Ana',
      metadata: {},
    },
  ],
}

describe('NotificationsPage delete', () => {
  beforeEach(() => {
    fetchWithAuth.mockReset()
  })

  it('deletes a notification from the detail modal and removes it from the list', async () => {
    const user = userEvent.setup()
    fetchWithAuth.mockImplementation((url: string, opts?: RequestInit) => {
      if (url === '/api/v1/notifications/?global=true') {
        return Promise.resolve({ ok: true, json: async () => listResponse } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && !opts) {
        // detail fetch on modal open
        return Promise.resolve({ ok: true, json: async () => listResponse.results[0] } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && opts?.method === 'PATCH') {
        return Promise.resolve({ ok: true, json: async () => ({}) } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && opts?.method === 'DELETE') {
        return Promise.resolve({ ok: true, status: 204 } as Response)
      }
      return Promise.resolve({ ok: false, status: 404 } as Response)
    })

    render(<NotificationsPage />)
    await screen.findByText('Animal actualizado')

    await user.click(screen.getByText('Animal actualizado'))
    await user.click(await screen.findByLabelText('Eliminar notificación'))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(screen.queryByText('Sin notificaciones')).toBeInTheDocument())
    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/notifications/n1/', { method: 'DELETE' })
  })

  it('restores the notification and shows an error toast when the delete fails', async () => {
    const user = userEvent.setup()
    fetchWithAuth.mockImplementation((url: string, opts?: RequestInit) => {
      if (url === '/api/v1/notifications/?global=true') {
        return Promise.resolve({ ok: true, json: async () => listResponse } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && !opts) {
        return Promise.resolve({ ok: true, json: async () => listResponse.results[0] } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && opts?.method === 'PATCH') {
        return Promise.resolve({ ok: true, json: async () => ({}) } as Response)
      }
      if (url === '/api/v1/notifications/n1/' && opts?.method === 'DELETE') {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({ detail: 'No encontrado.' }),
        } as Response)
      }
      return Promise.resolve({ ok: false, status: 404 } as Response)
    })

    render(<NotificationsPage />)
    await screen.findByText('Animal actualizado')

    await user.click(screen.getByText('Animal actualizado'))
    await user.click(await screen.findByLabelText('Eliminar notificación'))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    expect((await screen.findAllByText('No encontrado.')).length).toBeGreaterThan(0)

    // rolled back: the row is never removed from the list underneath
    expect(screen.queryByText('Sin notificaciones')).not.toBeInTheDocument()
    expect(screen.getAllByText('Animal actualizado').length).toBeGreaterThan(0)
  })
})
