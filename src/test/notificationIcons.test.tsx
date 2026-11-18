import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: vi.fn(),
}))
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

import { NotificationBell } from '@/components/shared/NotificationBell'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { Icon } from '@/components/ui/icon'
import { TYPE_META, getNotificationIcon } from '@/features/notifications/notificationTypes'
import { useNotifications } from '@/hooks/useNotifications'

const notif = (id: string, type: string, message: string) => ({
  id,
  type,
  message,
  read: false,
  created_at: '2026-01-01T00:00:00Z',
  actor: null,
  metadata: {},
})

describe('icon names', () => {
  // `Icon` renders nothing for a name lucide does not have, so a typo in the
  // shared map would blank the icon without any error.
  it.each(Object.keys(TYPE_META))('%s resolves to a real lucide icon', (type) => {
    const { container } = render(<Icon name={getNotificationIcon(type).icon} />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})

describe('NotificationBell icons', () => {
  beforeEach(() => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [
        notif('1', 'animal_enfermo', 'Un animal enfermó'),
        notif('2', 'vacuna_vencida', 'Una vacuna venció'),
        notif('3', 'tipo_inventado', 'Algo que el back no emite'),
      ],
      unreadCount: 3,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
  })

  const iconOf = (message: string) => {
    const row = screen.getByText(message).closest('div[class*="flex gap-3"]') as HTMLElement
    return row.querySelector('svg') as SVGElement
  }

  it('draws the mapped icon and color for types the old bell did not know', async () => {
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))

    expect(iconOf('Un animal enfermó')).toHaveClass('lucide-heart-pulse', 'text-destructive-900')
    expect(iconOf('Una vacuna venció')).toHaveClass('lucide-calendar-x', 'text-destructive-900')
  })

  it('falls back to the generic bell for a type it does not know', async () => {
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))

    expect(iconOf('Algo que el back no emite')).toHaveClass('lucide-bell', 'text-muted-foreground')
  })
})

describe('NotificationsPage modules', () => {
  const results = [
    notif('1', 'lote_sobrecosto', 'Lote con sobrecosto'),
    notif('2', 'trial_5_days', 'Tu trial vence en 5 días'),
    notif('3', 'animal_created', 'Animal creado'),
    notif('4', 'tipo_inventado', 'Algo que el back no emite'),
  ]

  beforeEach(() => {
    fetchWithAuth.mockReset()
    fetchWithAuth.mockResolvedValue({ ok: true, json: async () => ({ results }) } as Response)
  })

  const rowOf = (message: string) => screen.getByText(message).closest('button') as HTMLElement

  it('gives each type its module icon and the generic bell to an unknown one', async () => {
    render(<NotificationsPage />)
    await screen.findByText('Animal creado')

    expect(rowOf('Animal creado').querySelector('svg')).toHaveClass('lucide-beef')
    expect(rowOf('Lote con sobrecosto').querySelector('svg')).toHaveClass('lucide-trending-up')
    expect(rowOf('Tu trial vence en 5 días').querySelector('svg')).toHaveClass('lucide-credit-card')
    expect(rowOf('Algo que el back no emite').querySelector('svg')).toHaveClass('lucide-bell')
  })

  it('keeps "Marcar todas como leídas" visible and disabled when all notifications are read', async () => {
    fetchWithAuth.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: results.map((r) => ({ ...r, read: true })),
      }),
    } as Response)
    render(<NotificationsPage />)
    await screen.findByText('Animal creado')

    const markAllBtn = screen.getByRole('button', { name: /Marcar todas como leídas/ })
    expect(markAllBtn).toBeDisabled()
  })

  it('orders module filter options matching sidebar order with non-sidebar entries at the end', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await screen.findByText('Animal creado')

    await user.click(screen.getByLabelText('Módulo'))
    const expected = [
      'Todos los módulos',
      'Animales',
      'Cultivos',
      'Insumos',
      'Herramientas',
      'Producción',
      'Salud Animal',
      'Usuarios',
      'Sedes',
      'Finanzas',
      'Suscripción',
      'Empresa',
      'Importación CSV',
      'Exportación CSV',
    ]
    const menu =
      document.body.querySelector('[data-select-menu], ul, [role="listbox"]') ??
      screen.getAllByText('Exportación CSV').at(-1)!.closest('div')!
    const rendered = Array.from(menu.querySelectorAll('button'))
      .map((el) => el.textContent?.trim())
      .filter(Boolean)
    expect(rendered).toEqual(expected)
  })

  it('filters the subscription notifications by their own module', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await screen.findByText('Animal creado')

    await user.click(screen.getByLabelText('Módulo'))
    // The summary chips also name the module: the option is the copy in the open menu, rendered last.
    await user.click((await screen.findAllByText('Suscripción')).at(-1)!)

    expect(screen.getByText('Tu trial vence en 5 días')).toBeInTheDocument()
    expect(screen.queryByText('Animal creado')).not.toBeInTheDocument()
    expect(screen.queryByText('Lote con sobrecosto')).not.toBeInTheDocument()
  })

  it('filters a type the old page map left out (lote_sobrecosto) under Producción', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await screen.findByText('Animal creado')

    await user.click(screen.getByLabelText('Módulo'))
    await user.click((await screen.findAllByText('Producción')).at(-1)!)

    expect(screen.getByText('Lote con sobrecosto')).toBeInTheDocument()
    expect(screen.queryByText('Tu trial vence en 5 días')).not.toBeInTheDocument()
    expect(screen.queryByText('Animal creado')).not.toBeInTheDocument()
  })
})
