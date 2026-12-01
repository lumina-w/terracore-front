import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
}))

import { fetchAllPages, fetchWithAuth } from '@/services/auth'
import {
  fromBackend,
  getUsuarios,
  inviteUsuario,
  sendResetPassword,
  updateUsuario,
} from '@/features/usuarios/usuariosService'
import type { Usuario } from '@/features/usuarios/types'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

const ADMIN_ROW = {
  id: 'u-1',
  code: 'USR-001',
  full_name: 'Ana Admin',
  email: 'ana@finca.co',
  role: 'admin' as const,
  phone: '3001112233',
  position: 'gerente',
  documento: '1032',
  company_direction: 'Km 4',
  is_active: true,
  date_joined: '2026-01-15T00:00:00-05:00',
  last_login: null,
}

const DRAFT: Usuario = {
  _uuid: 'u-2',
  id: 'USR-002',
  nombre: 'Carlos Operario',
  rol: 'Operario',
  correo: 'carlos@finca.co',
  telefono: '3002223344',
  position: 'Capataz',
  documento: '',
  company_direction: 'Km 4',
  farm_name: '',
  nit: '',
  avatar: null,
  activo: false,
  ultimoAcceso: '',
  ingreso: '2026-02-01',
}

beforeEach(() => {
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchAllPages).mockReset()
})

describe('GET auth/users/', () => {
  it('maps the full admin row', () => {
    const u = fromBackend(ADMIN_ROW)
    expect(u.correo).toBe('ana@finca.co')
    expect(u.ingreso).toBe('2026-01-15')
  })

  it('tolerates the reduced directory a non-admin receives', async () => {
    vi.mocked(fetchAllPages).mockResolvedValue([
      {
        id: 'u-3',
        code: 'USR-003',
        full_name: 'Vera Vet',
        role: 'operator',
        position: 'veterinario',
        is_active: true,
      },
    ])

    const [u] = await getUsuarios()

    expect(u).toMatchObject({
      _uuid: 'u-3',
      nombre: 'Vera Vet',
      position: 'Veterinario',
      correo: '',
      telefono: '',
      ingreso: '',
      ultimoAcceso: '',
      activo: true,
    })
  })
})

describe('inviteUsuario', () => {
  it('sends the joining date, state, and notes, and no company_direction', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        user: { ...ADMIN_ROW, id: 'u-2', role: 'operator' },
        email: 'carlos@finca.co',
        invitation_sent: true,
        detail: 'Enviamos a carlos@finca.co un enlace para crear su contraseña.',
      }),
    )

    const result = await inviteUsuario({ ...DRAFT, notas: '  Turno mañana  ' })

    const [, init] = vi.mocked(fetchWithAuth).mock.calls[0]
    const body = JSON.parse(String(init?.body))
    expect(body.date_joined).toBe('2026-02-01')
    expect(body.is_active).toBe(false)
    expect(body.notes).toBe('Turno mañana')
    expect(body).not.toHaveProperty('company_direction')
    expect(result).toMatchObject({
      email: 'carlos@finca.co',
      invitationSent: true,
      detail: 'Enviamos a carlos@finca.co un enlace para crear su contraseña.',
    })
    expect(result).not.toHaveProperty('temp_password')
  })

  it('reports an invitation email that could not be sent', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(201, {
        user: { ...ADMIN_ROW, id: 'u-2' },
        email: 'carlos@finca.co',
        invitation_sent: false,
        detail: 'Usuario creado, pero no pudimos enviar el correo.',
      }),
    )

    const result = await inviteUsuario(DRAFT)

    expect(result.invitationSent).toBe(false)
    expect(result.detail).toBe('Usuario creado, pero no pudimos enviar el correo.')
  })
})

describe('sendResetPassword', () => {
  it('posts to the resend endpoint and resolves on success', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { detail: 'ok' }))

    await expect(sendResetPassword('u-2')).resolves.toBeUndefined()

    const [url, init] = vi.mocked(fetchWithAuth).mock.calls[0]
    expect(String(url)).toContain('/u-2/reset-password/')
    expect(init?.method).toBe('POST')
  })

  it('rejects with the backend detail when the email could not be sent (400)', async () => {
    const detail = 'No pudimos enviar el correo. Intenta de nuevo en unos minutos.'
    vi.mocked(fetchWithAuth).mockResolvedValue(
      jsonResponse(400, { detail, code: 'invitation_email_failed', invitation_sent: false }),
    )

    await expect(sendResetPassword('u-2')).rejects.toMatchObject({ status: 400, message: detail })
  })

  it('lets a network failure through untouched, for the offline rule', async () => {
    vi.mocked(fetchWithAuth).mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(sendResetPassword('u-2')).rejects.toBeInstanceOf(TypeError)
  })
})

describe('updateUsuario', () => {
  it('sends the state but neither company_direction nor the joining date', async () => {
    vi.mocked(fetchWithAuth).mockResolvedValue(jsonResponse(200, { ...ADMIN_ROW, id: 'u-2' }))

    await updateUsuario(DRAFT)

    const [url, init] = vi.mocked(fetchWithAuth).mock.calls[0]
    expect(url).toBe('/api/v1/auth/users/u-2/')
    expect(init?.method).toBe('PATCH')
    const body = JSON.parse(String(init?.body))
    expect(body.is_active).toBe(false)
    expect(body).not.toHaveProperty('company_direction')
    expect(body).not.toHaveProperty('date_joined')
  })
})
