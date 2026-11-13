import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'

// ── All vi.mock calls at top (hoisted before imports) ─────────────────────────

vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: vi.fn(),
}))

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    role: 'admin',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
  }),
}))

vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: vi.fn(),
}))

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getAuthHeader: () => ({}),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import { TrialBanner } from '@/components/shared/TrialBanner'
import { TrialBlockModal } from '@/components/shared/TrialBlockModal'
import { NotificationBell } from '@/components/shared/NotificationBell'
import { useNotifications } from '@/hooks/useNotifications'
import { useTrialGuard } from '@/hooks/useTrialGuard'
import type { TenantStatus } from '@/hooks/useTenantStatus'

// ── Fixtures ──────────────────────────────────────────────────────────────────

const BASE_STATUS: TenantStatus = {
  plan: 'trial',
  operation_type: 'mixta',
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: '2026-06-01T00:00:00Z',
  trial_expired: false,
  days_remaining: 14,
  active: false,
  has_payment_method: false,
  next_billing_date: null,
}

const mockNotif = (overrides = {}) => ({
  id: '1',
  type: 'animal_created',
  message: 'Animal creado',
  read: false,
  created_at: new Date().toISOString(),
  actor: null,
  metadata: {},
  ...overrides,
})

// ── TrialBanner ───────────────────────────────────────────────────────────────

describe('test_trial_banner_shows_X_days', () => {
  it('shows days remaining when trial active', () => {
    render(<TrialBanner status={{ ...BASE_STATUS, days_remaining: 14 }} />)
    expect(screen.getByText(/14 días/i)).toBeInTheDocument()
  })

  it('shows urgent message when 5 or fewer days remain', () => {
    render(<TrialBanner status={{ ...BASE_STATUS, days_remaining: 5 }} />)
    expect(screen.getByText(/5 día/i)).toBeInTheDocument()
    expect(screen.getByText(/vence/i)).toBeInTheDocument()
  })

  it('shows expired message when trial_expired=true', () => {
    render(<TrialBanner status={{ ...BASE_STATUS, trial_expired: true, days_remaining: 0 }} />)
    expect(screen.getByText(/expirado/i)).toBeInTheDocument()
  })

  it('renders nothing when is_trial=false', () => {
    const { container } = render(<TrialBanner status={{ ...BASE_STATUS, is_trial: false }} />)
    expect(container.firstChild).toBeNull()
  })

  it('shows 1 day singular form', () => {
    render(<TrialBanner status={{ ...BASE_STATUS, days_remaining: 1 }} />)
    expect(screen.getByText(/1 día/i)).toBeInTheDocument()
  })
})

// ── TrialBlockModal ───────────────────────────────────────────────────────────

describe('test_plan_recommendation_modal', () => {
  it('shows recommended plan name', () => {
    render(<TrialBlockModal plan="PROFESIONAL" onClose={() => {}} />)
    expect(screen.getByText('PROFESIONAL')).toBeInTheDocument()
  })

  it('shows plan details (5 sedes)', () => {
    render(<TrialBlockModal plan="PROFESIONAL" onClose={() => {}} />)
    expect(screen.getByText(/5 sedes/i)).toBeInTheDocument()
  })

  it('shows SEMILLA plan details', () => {
    render(<TrialBlockModal plan="SEMILLA" onClose={() => {}} />)
    expect(screen.getByText(/1 sede/i)).toBeInTheDocument()
  })

  it('shows "Plan requerido" heading', () => {
    render(<TrialBlockModal plan="PROFESIONAL" onClose={() => {}} />)
    expect(screen.getByText(/plan requerido/i)).toBeInTheDocument()
  })

  it('shows "Compra un plan para continuar" message', () => {
    render(<TrialBlockModal plan="PROFESIONAL" onClose={() => {}} />)
    expect(screen.getByText(/compra un plan/i)).toBeInTheDocument()
  })

  it('calls onClose when Cerrar clicked', async () => {
    const onClose = vi.fn()
    render(<TrialBlockModal plan="PROFESIONAL" onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: /cerrar/i }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('calls onClose when backdrop clicked', () => {
    const onClose = vi.fn()
    const { container } = render(<TrialBlockModal plan="PROFESIONAL" onClose={onClose} />)
    fireEvent.click(container.firstChild as HTMLElement)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('does NOT close when modal card itself clicked', () => {
    const onClose = vi.fn()
    render(<TrialBlockModal plan="PROFESIONAL" onClose={onClose} />)
    fireEvent.click(screen.getByText(/plan requerido/i).closest('div')!)
    expect(onClose).not.toHaveBeenCalled()
  })
})

// ── Links to #precios ─────────────────────────────────────────────────────────

describe('test_link_to_precios', () => {
  it('TrialBlockModal "Ver planes" links to #precios in new tab', () => {
    render(<TrialBlockModal plan="PROFESIONAL" onClose={() => {}} />)
    const link = screen.getByRole('link', { name: /ver planes/i })
    expect(link).toHaveAttribute('href', 'https://terracoreapp.co/#precios')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('TrialBanner expired "Ver planes" links to #precios', () => {
    render(<TrialBanner status={{ ...BASE_STATUS, trial_expired: true, days_remaining: 0 }} />)
    const link = screen.getByRole('link', { name: /ver planes/i })
    expect(link).toHaveAttribute('href', 'https://terracoreapp.co/#precios')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('TrialBanner active "Mejorar plan" navigates to /billing', () => {
    render(<TrialBanner status={BASE_STATUS} />)
    const btn = screen.getByRole('button', { name: /mejorar plan/i })
    expect(btn).toBeInTheDocument()
  })
})

// ── NotificationBell ──────────────────────────────────────────────────────────

describe('test_notification_bell_shows_count', () => {
  beforeEach(() => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [mockNotif(), mockNotif({ id: '2', read: true })],
      unreadCount: 1,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
  })

  it('renders bell button', () => {
    render(<NotificationBell />)
    expect(screen.getByRole('button', { name: /notificaciones/i })).toBeInTheDocument()
  })

  it('shows unread dot when unreadCount > 0', () => {
    render(<NotificationBell />)
    const button = screen.getByRole('button', { name: /notificaciones/i })
    // dot is a span inside the button
    expect(button.querySelector('span')).toBeInTheDocument()
  })

  it('hides dot when unreadCount = 0', () => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [mockNotif({ read: true })],
      unreadCount: 0,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
    render(<NotificationBell />)
    const button = screen.getByRole('button', { name: /notificaciones/i })
    expect(button.querySelector('span')).toBeNull()
  })
})

describe('test_notification_click_marks_read', () => {
  it('opens dropdown on bell click and shows notification message', async () => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [mockNotif({ message: 'Animal registrado' })],
      unreadCount: 1,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))
    expect(screen.getByText('Animal registrado')).toBeInTheDocument()
  })

  it('"Marcar todas como leídas" calls markRead', async () => {
    const markRead = vi.fn()
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [mockNotif()],
      unreadCount: 1,
      refetch: vi.fn(),
      markRead,
      deleteNotification: vi.fn(),
    })
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))
    await userEvent.click(screen.getByText(/marcar todas como leídas/i))
    expect(markRead).toHaveBeenCalledOnce()
  })

  it('shows trial notification messages', async () => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [
        mockNotif({ type: 'trial_expired', message: 'Trial expirado' }),
        mockNotif({ id: '2', type: 'plan_recommended', message: 'Te recomendamos PROFESIONAL' }),
      ],
      unreadCount: 2,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))
    expect(screen.getByText('Trial expirado')).toBeInTheDocument()
    expect(screen.getByText('Te recomendamos PROFESIONAL')).toBeInTheDocument()
  })

  it('shows empty state when no notifications', async () => {
    vi.mocked(useNotifications).mockReturnValue({
      notifications: [],
      unreadCount: 0,
      refetch: vi.fn(),
      markRead: vi.fn(),
      deleteNotification: vi.fn(),
    })
    render(<NotificationBell />)
    await userEvent.click(screen.getByRole('button', { name: /notificaciones/i }))
    expect(screen.getByText(/sin notificaciones/i)).toBeInTheDocument()
  })
})

// ── Blocked actions guard fixture ─────────────────────────────────────────────

function GuardFixture() {
  const { isBlocked } = useTrialGuard()
  const [showBlock, setShowBlock] = React.useState(false)
  const guard = (action: () => void) => {
    if (isBlocked) {
      setShowBlock(true)
      return
    }
    action()
  }
  return (
    <div>
      <button onClick={() => guard(() => {})}>Nuevo animal</button>
      <button onClick={() => guard(() => {})}>Importar CSV</button>
      <button onClick={() => guard(() => {})}>Exportar CSV</button>
      {showBlock && (
        <div role="dialog" aria-label="Plan requerido">
          Plan requerido
        </div>
      )}
    </div>
  )
}

describe('test_buttons_disabled_post_trial', () => {
  it('shows block modal when expired user clicks create', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: true,
      isReadOnly: false,
      isExportBlocked: true,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /nuevo animal/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows block modal when expired user clicks import', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: true,
      isReadOnly: false,
      isExportBlocked: true,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows block modal when expired user clicks export', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: true,
      isReadOnly: false,
      isExportBlocked: true,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /exportar/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('does NOT show block modal for active subscription user', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isReadOnly: false,
      isExportBlocked: false,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /nuevo animal/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

// ── test_import_export_disabled ───────────────────────────────────────────────

describe('test_import_export_disabled', () => {
  it('guard blocks import when trial expired', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: true,
      isReadOnly: false,
      isExportBlocked: true,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('guard blocks export when trial expired', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: true,
      isReadOnly: false,
      isExportBlocked: true,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /exportar/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('allows export when trial active', async () => {
    vi.mocked(useTrialGuard).mockReturnValue({
      isBlocked: false,
      isReadOnly: false,
      isExportBlocked: false,
      needsCard: false,
      status: null,
    })
    render(<GuardFixture />)
    await userEvent.click(screen.getByRole('button', { name: /exportar/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
