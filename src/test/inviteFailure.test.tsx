import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, waitFor, act, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { ApiError } from '@/lib/apiError'
import { fetchWithAuth, saveTokens } from '@/services/auth'
import { inviteUsuario } from '@/features/usuarios/usuariosService'
import { useUsuarios } from '@/hooks/useUsuarios'
import { processPendingActions, wasQueued } from '@/lib/pendingActions'
import type { Usuario } from '@/features/usuarios/types'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const MAIL_FAILED = {
  detail:
    'No pudimos enviar el correo de invitación a ana@finca.co. Revisa la dirección e inténtalo de nuevo.',
  code: 'invitation_email_failed',
}

const DRAFT: Usuario = {
  _uuid: '',
  id: 'USR-002',
  nombre: 'Ana Gómez',
  rol: 'Operario',
  correo: 'ana@finca.co',
  telefono: '',
  position: '',
  documento: '',
  company_direction: '',
  farm_name: '',
  nit: '',
  avatar: null,
  activo: true,
  ultimoAcceso: '',
  ingreso: '2026-02-01',
}

async function putUsersCache(rows: unknown[]) {
  await fake.api_cache.put({
    key: '/api/v1/auth/users/',
    body: JSON.stringify({ count: rows.length, results: rows }),
    cached_at: 'then',
  })
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  saveTokens('access-1', 'refresh-1')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('invitation that the server refuses or fails', () => {
  it('a 4xx invitation_email_failed rejects with the detail and leaves no row anywhere', async () => {
    const original = [{ id: 'u-1', full_name: 'Yo', email: 'yo@finca.co', role: 'admin' }]
    await putUsersCache(original)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(MAIL_FAILED, 400)))

    const err = await inviteUsuario(DRAFT).catch((e) => e)

    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe(MAIL_FAILED.detail)
    expect(await fake.pending_actions.count()).toBe(0)
    const cached = JSON.parse(String((await fake.api_cache.get('/api/v1/auth/users/'))?.body))
    expect(cached.results).toEqual(original)
  })

  it.each([500, 502, 503, 504])(
    'a %i answer on the invite POST is an error, not a queued optimistic user',
    async (status) => {
      await putUsersCache([{ id: 'u-1', full_name: 'Yo' }])
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('bad gateway', { status })))

      const res = await fetchWithAuth('/api/v1/auth/users/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: 'Ana', email: 'ana@finca.co', role: 'operator' }),
      })

      expect(res.ok).toBe(false)
      expect(res.status).toBe(status)
      expect(wasQueued(res)).toBe(false)
      expect(await fake.pending_actions.count()).toBe(0)
      const cached = JSON.parse(String((await fake.api_cache.get('/api/v1/auth/users/'))?.body))
      expect(cached.results).toHaveLength(1)
      await expect(inviteUsuario(DRAFT)).rejects.toBeInstanceOf(ApiError)
    },
  )

  it('only a request that never reached the server is queued', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const res = await fetchWithAuth('/api/v1/auth/users/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Ana', email: 'ana@finca.co', role: 'operator' }),
    })
    expect(wasQueued(res)).toBe(true)
    expect(await fake.pending_actions.count()).toBe(1)
  })

  it('a queued invitation that the server then refuses ends as a refusal with the detail', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await fetchWithAuth('/api/v1/auth/users/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: 'Ana', email: 'ana@finca.co', role: 'operator' }),
    })

    await processPendingActions(async () => json(MAIL_FAILED, 400))

    expect(await fake.pending_actions.count()).toBe(0)
    const [rejection] = await fake.sync_rejections.toArray()
    expect(rejection).toMatchObject({ module: 'Usuarios', message: MAIL_FAILED.detail })
  })

  it('the hook does not reload the list nor touch the plan limits when the invite fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === 'POST'
          ? json(MAIL_FAILED, 400)
          : json({
              count: 1,
              results: [{ id: 'u-1', full_name: 'Yo', email: 'yo@finca.co', role: 'admin' }],
            }),
      ),
    )
    const onStatus = vi.fn()
    window.addEventListener('tc:tenant-status-changed', onStatus)

    const { result } = renderHook(() => useUsuarios())
    await waitFor(() => expect(result.current.usuarios).toHaveLength(1))
    const gets = () =>
      vi.mocked(fetch).mock.calls.filter(([, init]) => (init?.method ?? 'GET') === 'GET').length
    const before = gets()

    await act(async () => {
      await expect(result.current.invite(DRAFT)).rejects.toThrow(MAIL_FAILED.detail)
    })

    expect(gets()).toBe(before)
    expect(result.current.usuarios).toHaveLength(1)
    expect(onStatus).not.toHaveBeenCalled()
    window.removeEventListener('tc:tenant-status-changed', onStatus)
  })
})

describe('Usuarios page invite form', () => {
  it('keeps the form open, shows the detail and lets the user retry', async () => {
    vi.resetModules()
    const invite = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, MAIL_FAILED.detail, MAIL_FAILED))
      .mockResolvedValueOnce({
        user: { ...DRAFT, _uuid: 'u-9' },
        email: 'ana@finca.co',
        invitationSent: true,
        detail: 'ok',
        queued: false,
      })
    vi.doMock('@/hooks/useUsuarios', () => ({
      useUsuarios: () => ({
        usuarios: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        invite,
        update: vi.fn(),
        remove: vi.fn(),
      }),
    }))
    vi.doMock('@/components/layout/AppLayout', () => ({
      AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    }))
    vi.doMock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: true }) }))
    vi.doMock('@/hooks/useTenantStatus', () => ({ useTenantStatus: () => null }))
    vi.doMock('@/hooks/useTrialGuard', () => ({
      useTrialGuard: () => ({ isBlocked: false, isReadOnly: false }),
    }))
    const { UsuariosPage } = await import('@/features/usuarios/usuarios-page')

    render(
      <MemoryRouter>
        <UsuariosPage />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getAllByRole('button', { name: /Invitar/ })[0])
    await userEvent.type(screen.getByPlaceholderText('Ej. Carlos Mejía'), 'Ana Gómez')
    await userEvent.type(screen.getByPlaceholderText('usuario@terracore.co'), 'ana@finca.co')
    // Phone and job title are required since the semilla finance merge.
    await userEvent.type(screen.getByPlaceholderText('300 000 0000'), '3001234567')
    await userEvent.type(screen.getByPlaceholderText('Ej. Veterinario, Gerente'), 'Veterinaria')
    await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cédula de ciudadanía' }))
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.click(screen.getByRole('button', { name: /Enviar invitación/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent(MAIL_FAILED.detail)
    expect(screen.getByText('Invitar nuevo usuario')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('usuario@terracore.co')).toHaveValue('ana@finca.co')
    expect(screen.queryByText(/Invitación enviada/)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /Enviar invitación/ }))
    expect(await screen.findByText('Invitación enviada a ana@finca.co')).toBeInTheDocument()
    expect(invite).toHaveBeenCalledTimes(2)
  })

  it('orders Rol, Estado (admin-editable), Fecha de ingreso, Último acceso, ID, and Notas, and highlights empty required fields without messages', async () => {
    vi.resetModules()
    vi.doMock('@/hooks/useUsuarios', () => ({
      useUsuarios: () => ({
        usuarios: [],
        loading: false,
        error: null,
        refetch: vi.fn(),
        invite: vi.fn(),
        update: vi.fn(),
        remove: vi.fn(),
      }),
    }))
    vi.doMock('@/components/layout/AppLayout', () => ({
      AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    }))
    vi.doMock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: true }) }))
    vi.doMock('@/hooks/useTenantStatus', () => ({ useTenantStatus: () => null }))
    vi.doMock('@/hooks/useTrialGuard', () => ({
      useTrialGuard: () => ({ isBlocked: false, isReadOnly: false }),
    }))
    const { UsuariosPage } = await import('@/features/usuarios/usuarios-page')
    const { todayInBogota } = await import('@/lib/dates')

    render(
      <MemoryRouter>
        <UsuariosPage />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getAllByRole('button', { name: /Invitar/ })[0])

    // Empty required inputs are highlighted in red (aria-invalid) with no error text underneath.
    const nameInput = screen.getByPlaceholderText('Ej. Carlos Mejía')
    expect(nameInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText(/Este campo es obligatorio/i)).toBeNull()

    const [y, m, d] = todayInBogota().split('-')
    const expectedDate = `${d}/${m}/${y}`

    const rolBtn = within(screen.getByRole('dialog')).getByRole('button', { name: 'Rol' })
    const estadoBtn = screen.getByRole('button', { name: 'Estado' })
    expect(estadoBtn).toBeEnabled()

    const fechaInput = screen.getByDisplayValue(expectedDate)
    expect(fechaInput).toBeDisabled()
    expect(fechaInput).toHaveAttribute('readonly')

    const lastAccessInput = screen.getByDisplayValue('-')
    const idInput = screen.getByDisplayValue('USR-001')
    const notesInput = screen.getByPlaceholderText('Notas internas del usuario…')

    const cells = [rolBtn, estadoBtn, fechaInput, lastAccessInput, idInput, notesInput].map((el) =>
      el.closest('.min-w-0'),
    )
    for (const cell of cells) {
      expect(cell).not.toBeNull()
      expect(cell).not.toHaveClass('md:col-span-2')
    }
    for (let i = 0; i < cells.length - 1; i++) {
      expect(cells[i]?.nextElementSibling).toBe(cells[i + 1])
    }
  })
})
