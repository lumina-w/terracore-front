import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// The backend writes a `csv_import_request` notification from
// `POST /notifications/log-csv/` with action `importacion`: the import has
// already happened by then, nobody is being asked for anything. The title the
// detail modal shows for that type has to say so.

vi.mock('@/components/layout/AppLayout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ tools: true }),
}))
vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'admin', isAdmin: true, canWrite: true, canDelete: true }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationsPage } from '@/features/notifications/NotificationsPage'

interface ListedNotification {
  id: string
  type: string
  titulo: string
  message: string
  read: boolean
  created_at: string
  actor: string
  metadata: Record<string, unknown>
}

// What notifications/views.py builds for an import of 12 animals.
const importNotification: ListedNotification = {
  id: 'n-import',
  type: 'csv_import_request',
  titulo: 'Importación CSV: animales',
  message: 'Ana importó 12 registros en animales',
  read: false,
  created_at: '2026-09-29T15:00:00Z',
  actor: 'Ana',
  metadata: { action: 'importacion', module: 'animales', row_count: 12 },
}

/** Opens a notification of the list and returns once the modal shows it. */
async function open(notification: ListedNotification) {
  fetchWithAuth.mockImplementation((url: string, opts?: RequestInit) => {
    if (url === '/api/v1/notifications/?global=true') {
      return Promise.resolve({ ok: true, json: async () => ({ results: [notification] }) })
    }
    if (url === `/api/v1/notifications/${notification.id}/` && !opts) {
      return Promise.resolve({ ok: true, json: async () => notification })
    }
    if (url === `/api/v1/notifications/${notification.id}/` && opts?.method === 'PATCH') {
      return Promise.resolve({ ok: true, json: async () => ({}) })
    }
    return Promise.resolve({ ok: false, status: 404 })
  })
  const user = userEvent.setup()
  render(<NotificationsPage />)
  await user.click(await screen.findByText(notification.message))
}

describe('NotificationsPage: csv_import_request', () => {
  beforeEach(() => fetchWithAuth.mockReset())

  it('titles an import that already happened as done, not as a request', async () => {
    await open(importNotification)

    expect(await screen.findByText('Importación CSV realizada: Animales')).toBeInTheDocument()
    expect(screen.queryByText(/Solicitud de importación/)).not.toBeInTheDocument()
  })

  it('names the module the way an export does, also for cultivos', async () => {
    await open({
      ...importNotification,
      message: 'Ana importó 3 registros en cultivos',
      metadata: { action: 'importacion', module: 'cultivos', row_count: 3 },
    })

    expect(await screen.findByText('Importación CSV realizada: Cultivos')).toBeInTheDocument()
  })

  it('keeps the plain title when the notification does not say the module', async () => {
    await open({ ...importNotification, metadata: {} })

    expect(await screen.findByText('Importación CSV realizada')).toBeInTheDocument()
  })

  it('titles the export of cultivos with its name, not the raw key', async () => {
    await open({
      ...importNotification,
      id: 'n-export',
      type: 'csv_export_completado',
      message: 'Ana exportó 8 filas de cultivos',
      metadata: { action: 'exportacion', module: 'cultivos', row_count: 8 },
    })

    expect(await screen.findByText('Cultivos exportado')).toBeInTheDocument()
  })
})
