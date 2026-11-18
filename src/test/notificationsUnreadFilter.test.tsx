import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => ({ tools: true }) }))
vi.mock('@/hooks/useActivityRefresh', () => ({ useActivityRefresh: () => {} }))
const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationsPage } from '@/features/notifications/NotificationsPage'

const notif = (id: string, message: string, read: boolean) => ({
  id,
  type: 'animal_created',
  message,
  read,
  created_at: new Date().toISOString(),
  metadata: {},
  actor: null,
})

describe('NotificationsPage "No leídas"', () => {
  it('keeps only the unread entries and shows how many there are', async () => {
    fetchWithAuth.mockResolvedValue(
      new Response(
        JSON.stringify({
          notifications: [notif('1', 'Leída antes', true), notif('2', 'Nueva sin leer', false)],
        }),
      ),
    )
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await screen.findByText('Leída antes')

    await user.click(screen.getByRole('tab', { name: 'No leídas (1)' }))

    expect(screen.getByText('Nueva sin leer')).toBeInTheDocument()
    expect(screen.queryByText('Leída antes')).not.toBeInTheDocument()
  })

  it('says there is nothing unread instead of a generic empty list', async () => {
    fetchWithAuth.mockResolvedValue(
      new Response(JSON.stringify({ notifications: [notif('1', 'Leída antes', true)] })),
    )
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await screen.findByText('Leída antes')

    await user.click(screen.getByRole('tab', { name: 'No leídas (0)' }))

    expect(screen.getByText('No tienes notificaciones sin leer')).toBeInTheDocument()
    expect(screen.queryByText('Leída antes')).not.toBeInTheDocument()
  })
})
