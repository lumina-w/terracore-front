import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// `GET /notifications/{id}/` of a tool notification answers 403 when the plan
// has no Herramientas (a tenant that came down from Profesional can still hold
// old ones). The list, PATCH (mark as read) and DELETE stay open, so the modal
// has to say why there is no detail without taking anything else away.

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

const TOOL_MESSAGE = 'Ana actualizó la herramienta Pala'
const ANIMAL_MESSAGE = 'Ana actualizó el animal Lola'

const toolNotification = {
  id: 'n-tool',
  type: 'tool_updated',
  titulo: '',
  message: TOOL_MESSAGE,
  read: false,
  created_at: '2026-09-20T15:00:00Z',
  actor: 'Ana',
  // What the list already carries: the change as it was recorded, plus a field
  // that the detail would refresh with the live row.
  metadata: {
    model: 'tool',
    id: 't-1',
    nombre: 'Pala',
    condicion: 'bueno',
    cambios: { costo_mantenimiento: { antes: '1000', despues: '2000' } },
  },
}

const animalNotification = {
  id: 'n-animal',
  type: 'animal_updated',
  titulo: '',
  message: ANIMAL_MESSAGE,
  read: true,
  created_at: '2026-09-21T15:00:00Z',
  actor: 'Ana',
  metadata: { model: 'animal', id: 'a-1', nombre: 'Lola' },
}

// The body the API sends for the plan gate: the handler files the plan info of
// `ModuleNotAvailableError` under `errors`, next to a generic `detail`.
const planGateBody = {
  detail: 'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.',
  errors: {
    message: ['Módulo no disponible en tu plan'],
    current_plan: ['semilla'],
    required_plan: ['profesional'],
    upgrade_url: ['https://terracoreapp.co/#precios'],
  },
}

function answer(status: number, body: unknown = {}) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response)
}

beforeEach(() => {
  fetchWithAuth.mockReset()
  fetchWithAuth.mockImplementation((url: string, opts?: RequestInit) => {
    if (url === '/api/v1/notifications/?global=true') {
      return answer(200, { results: [toolNotification, animalNotification] })
    }
    if (url === '/api/v1/notifications/n-tool/' && !opts) return answer(403, planGateBody)
    if (url === '/api/v1/notifications/n-animal/' && !opts) {
      return answer(200, {
        ...animalNotification,
        metadata: { ...animalNotification.metadata, peso_kg: '450.00', estado_salud: 'sano' },
      })
    }
    if (opts?.method === 'PATCH') return answer(200)
    if (opts?.method === 'DELETE') return answer(204)
    return answer(404)
  })
})

/** Opens the tool notification from the list; resolves once its modal is on screen. */
async function openToolNotification(user: ReturnType<typeof userEvent.setup>) {
  render(<NotificationsPage />)
  await user.click(await screen.findByText(TOOL_MESSAGE))
  await screen.findByText('Herramienta actualizada')
}

describe('notification detail refused by the plan (403)', () => {
  it('says why with the message of the server and keeps what the list already knows', async () => {
    const user = userEvent.setup()
    await openToolNotification(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Módulo no disponible en tu plan')
    // Title, message and the recorded change are still there.
    expect(screen.getByText('Qué cambió')).toBeInTheDocument()
    expect(screen.getByText('Costo de mantenimiento')).toBeInTheDocument()
    // The block that presents the live row is left out, and so is the line
    // that says there is nothing more to see.
    expect(screen.queryByText('Estado actual del registro')).not.toBeInTheDocument()
    expect(screen.queryByText('Sin detalles adicionales para esta notificación.')).toBeNull()
  })

  it('can be closed and the notification stays in the list', async () => {
    const user = userEvent.setup()
    await openToolNotification(user)
    await screen.findByRole('alert')
    expect(screen.getAllByText(TOOL_MESSAGE)).toHaveLength(2) // list row + modal

    await user.click(screen.getByRole('button', { name: 'Cerrar' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getAllByText(TOOL_MESSAGE)).toHaveLength(1)
    expect(screen.getByText(ANIMAL_MESSAGE)).toBeInTheDocument()
  })

  it('is marked as read on open, and can still be deleted from the modal', async () => {
    const user = userEvent.setup()
    await openToolNotification(user)

    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/notifications/n-tool/', {
      method: 'PATCH',
    })

    // The modal offers delete when the page gives it the function.
    await user.click(screen.getByLabelText('Eliminar notificación'))
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(screen.queryByText(TOOL_MESSAGE)).not.toBeInTheDocument())
    expect(fetchWithAuth).toHaveBeenCalledWith('/api/v1/notifications/n-tool/', {
      method: 'DELETE',
    })
    expect(screen.getByText(ANIMAL_MESSAGE)).toBeInTheDocument()
  })

  it('does not touch the detail of the other types', async () => {
    const user = userEvent.setup()
    render(<NotificationsPage />)
    await user.click(await screen.findByText(ANIMAL_MESSAGE))

    expect(await screen.findByText('Peso')).toBeInTheDocument()
    expect(screen.getByText('450')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
