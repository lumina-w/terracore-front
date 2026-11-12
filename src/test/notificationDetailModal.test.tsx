import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({ role: 'operator', isAdmin: false, canWrite: true, canDelete: false }),
}))

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn().mockResolvedValue({ ok: false }),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}))

import { NotificationDetailModal } from '@/components/NotificationDetailModal'
import type { AppNotification } from '@/hooks/useNotifications'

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

describe('NotificationDetailModal titles', () => {
  it('shows the mapped title for a previously-missing real type', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({ type: 'stock_critico' })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Stock crítico')).toBeInTheDocument()
  })

  it("falls back to the backend's titulo when the type has no mapped title", () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({ type: 'tipo_futuro', titulo: 'Un título del backend' })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Un título del backend')).toBeInTheDocument()
  })

  it('falls back to the raw type when there is no mapped title and no titulo', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({ type: 'tipo_futuro', titulo: '' })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('tipo_futuro')).toBeInTheDocument()
  })
})

describe('NotificationDetailModal metadata keys', () => {
  it('reads the animal weight from peso_kg and does not require sexo', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({
          type: 'animal_updated',
          metadata: { model: 'animal', peso_kg: '450.00', estado_salud: 'sano' },
        })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Peso')).toBeInTheDocument()
    expect(screen.getByText('450')).toBeInTheDocument()
    expect(screen.queryByText('Sexo')).not.toBeInTheDocument()
  })

  it('reads tool costs from costo_adquisicion and costo_mantenimiento', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({
          type: 'tool_updated',
          metadata: { model: 'tool', costo_adquisicion: '100000', costo_mantenimiento: '5000' },
        })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Costo de adquisición')).toBeInTheDocument()
    expect(screen.getByText('Costo de mantenimiento')).toBeInTheDocument()
  })

  it('reads batch work hours from horas_trabajadas', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({
          type: 'batch_updated',
          metadata: { model: 'batch', horas_trabajadas: '8' },
        })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Horas de trabajo')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
  })

  it('reads the vaccine treatment cost from costo_tratamiento', () => {
    render(
      <NotificationDetailModal
        notification={makeNotif({
          type: 'vaccine_updated',
          metadata: { model: 'vaccine_record', costo_tratamiento: '20000' },
        })}
        onClose={() => {}}
      />,
    )
    expect(screen.getByText('Costo')).toBeInTheDocument()
  })
})

describe('NotificationDetailModal next-dose reminders', () => {
  // What `_notificar_dosis_proximas` and `_notificar_vacunas_vencidas` write.
  const metadata = {
    model: 'vaccine_record',
    id: '0b0c6f0e-6a3e-4f43-9d0b-0d6f5a1f7c11',
    vacuna: 'Aftosa',
    codigo: 'VAC-007',
    animal: 'Lucera',
    animal_codigo: 'BOV-001',
    fecha_vencimiento: '2026-11-13',
  }

  it.each(['vacuna_hoy', 'vacuna_vencida'])(
    'shows the record of a %s reminder and leads to Salud Animal',
    (type) => {
      render(
        <NotificationDetailModal
          notification={makeNotif({ type, metadata, message: 'La próxima dosis de Aftosa' })}
          onClose={() => {}}
        />,
      )

      expect(screen.getByText('Vacuna')).toBeInTheDocument()
      expect(screen.getByText('Aftosa')).toBeInTheDocument()
      expect(screen.getByText('Lucera')).toBeInTheDocument()
      // The next-dose date is read as a date, not as the number 2026.
      expect(screen.getByText('Fecha de vencimiento')).toBeInTheDocument()
      expect(screen.getByText(/13 de noviembre de 2026/)).toBeInTheDocument()
      // Identifiers of the record are never shown as fields.
      expect(screen.queryByText(metadata.id)).not.toBeInTheDocument()
      expect(screen.queryByText('vaccine_record')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Ir a Salud animal' })).toBeInTheDocument()
    },
  )
})

describe('NotificationDetailModal delete', () => {
  it('does not show a delete button when onDelete is not provided', () => {
    render(<NotificationDetailModal notification={makeNotif({})} onClose={() => {}} />)
    expect(screen.queryByLabelText('Eliminar notificación')).not.toBeInTheDocument()
  })

  it('asks for confirmation, then calls onDelete and onClose', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(
      <NotificationDetailModal
        notification={makeNotif({ id: 'n42' })}
        onClose={onClose}
        onDelete={onDelete}
      />,
    )
    await user.click(screen.getByLabelText('Eliminar notificación'))
    expect(screen.getByText(/¿Eliminar esta notificación\?/)).toBeInTheDocument()
    expect(onDelete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(onDelete).toHaveBeenCalledWith('n42')
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('cancelling the confirmation never calls onDelete', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn().mockResolvedValue(undefined)
    render(
      <NotificationDetailModal
        notification={makeNotif({})}
        onClose={() => {}}
        onDelete={onDelete}
      />,
    )
    await user.click(screen.getByLabelText('Eliminar notificación'))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText(/¿Eliminar esta notificación\?/)).not.toBeInTheDocument()
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('shows the error and keeps the notification when onDelete rejects', async () => {
    const user = userEvent.setup()
    const onDelete = vi.fn().mockRejectedValue(new Error('No se pudo eliminar.'))
    const onClose = vi.fn()
    render(
      <NotificationDetailModal
        notification={makeNotif({})}
        onClose={onClose}
        onDelete={onDelete}
      />,
    )
    await user.click(screen.getByLabelText('Eliminar notificación'))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('No se pudo eliminar.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
