import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AppNotification } from '@/hooks/useNotifications'

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'admin', isAdmin: true, canWrite: true, canDelete: true }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn().mockResolvedValue({ ok: false }),
}))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))

const NOTIF: AppNotification = {
  id: 'n1',
  type: 'supply_updated',
  message: 'Actualizaste Urea',
  read: true,
  created_at: '2026-01-01T00:00:00Z',
  actor: null,
  metadata: { model: 'supply', nombre: 'Urea' },
}
vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: () => ({
    notifications: [NOTIF],
    markRead: vi.fn(),
    deleteNotification: vi.fn(),
  }),
}))

import { NotificacionesCampana } from '@/components/NotificacionesCampana'

describe('NotificacionesCampana', () => {
  it('closes the bell panel when a notification sends the user to its module', async () => {
    render(<NotificacionesCampana />)
    await userEvent.click(screen.getByRole('button', { name: 'Notificaciones' }))
    await userEvent.click(screen.getByText(/Urea/))
    await userEvent.click(screen.getByRole('button', { name: /Ir a Insumos|Ver en módulo/ }))
    expect(navigate).toHaveBeenCalledWith('/insumos?q=Urea')
    expect(screen.queryByText('Ver todas las notificaciones')).toBeNull()
  })
})
