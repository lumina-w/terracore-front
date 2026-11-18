import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'admin', isAdmin: true, canWrite: true, canDelete: true }),
}))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn().mockResolvedValue({ ok: false }),
}))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))

import { NotificationDetailModal } from '@/components/NotificationDetailModal'

describe('NotificationDetailModal on a CSV import', () => {
  it('goes to the module the rows were imported into', async () => {
    render(
      <NotificationDetailModal
        notification={{
          id: 'n1',
          type: 'csv_import_request',
          message: 'Importaste 3 filas',
          read: true,
          created_at: '2026-01-01T00:00:00Z',
          actor: null,
          metadata: { action: 'importacion', module: 'cultivos', row_count: 3 },
        }}
        onClose={() => {}}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Ir a Cultivos' }))
    expect(navigate).toHaveBeenCalledWith('/cultivos')
  })
})
