import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  changePassword: vi.fn(),
}))

import { fetchWithAuth } from '@/services/auth'
import { ProfileModal } from '@/components/shared/ProfileModal'

const json = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body, clone: () => ({}) }) as unknown as Response

const tokenFor = (role: string) => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'none' })}.${b64({ role })}.sig`
}

let patches: Record<string, unknown>[]

const setup = async (role: 'admin' | 'operator') => {
  patches = []
  localStorage.clear()
  localStorage.setItem('tc_access', tokenFor(role))
  const me = {
    full_name: 'Ana Gómez',
    email: 'ana@finca.co',
    role,
    phone: '+57 3000000000',
    position: 'Gerente',
    documento: '',
    documento_tipo: '',
  }
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/auth/users/me/')) {
      if (init?.method === 'PATCH') {
        patches.push(JSON.parse(String(init.body)))
        return json({ ...me, ...patches[patches.length - 1] })
      }
      return json(me)
    }
    return { ok: false, status: 404 } as Response
  })
  render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
  return screen.findByDisplayValue('ana@finca.co')
}

beforeEach(() => vi.clearAllMocks())

describe('ProfileModal own email', () => {
  it('lets any role edit it and sends it normalized', async () => {
    const email = await setup('operator')
    expect(email).toBeEnabled()
    await userEvent.clear(email)
    await userEvent.type(email, 'Nueva@Finca.co')
    await userEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' })[0])
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0].email).toBe('nueva@finca.co')
  })

  it('refuses an invalid address and does not send the email when unchanged', async () => {
    const email = await setup('admin')
    await userEvent.clear(email)
    await userEvent.type(email, 'no-es-correo')
    expect(screen.getByText('Escribe un correo válido.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Guardar cambios' })[0]).toBeDisabled()

    await userEvent.clear(email)
    await userEvent.type(email, 'ana@finca.co')
    const position = screen.getByDisplayValue('Gerente')
    await userEvent.clear(position)
    await userEvent.type(position, 'Dueña')
    await userEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' })[0])
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).not.toHaveProperty('email')
  })
})
