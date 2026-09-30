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
}))

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { NotificationsPage } from '@/features/notifications/NotificationsPage'

// What notifications/views.py builds for an import of 12 animals.
const importNotification = {
  id: 'n-import',
  type: 'csv_import_request',
  titulo: 'Importación CSV: Animales',
  message: 'Ana importó 12 registros en Animales',
  read: false,
  created_at: '2026-09-29T15:00:00Z',
  actor: 'Ana',
  metadata: { action: 'importacion', module: 'animales', row_count: 12 },
}

describe('NotificationsPage: csv_import_request', () => {
  beforeEach(() => {
    fetchWithAuth.mockReset()
    fetchWithAuth.mockImplementation((url: string, opts?: RequestInit) => {
      if (url === '/api/v1/notifications/?global=true') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ results: [importNotification] }),
        } as Response)
      }
      if (url === '/api/v1/notifications/n-import/' && !opts) {
        return Promise.resolve({ ok: true, json: async () => importNotification } as Response)
      }
      if (url === '/api/v1/notifications/n-import/' && opts?.method === 'PATCH') {
        return Promise.resolve({ ok: true, json: async () => ({}) } as Response)
      }
      return Promise.resolve({ ok: false, status: 404 } as Response)
    })
  })

  it('titles an import that already happened as done, not as a request', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage />)

    await user.click(await screen.findByText('Ana importó 12 registros en Animales'))

    expect(await screen.findByText('Importación CSV realizada')).toBeInTheDocument()
    expect(screen.queryByText(/Solicitud de importación/)).not.toBeInTheDocument()
  })
})
