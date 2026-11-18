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

const adminToken = () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'none' })}.${b64({ role: 'admin' })}.sig`
}

const operatorToken = () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
  return `${b64({ alg: 'none' })}.${b64({ role: 'operator' })}.sig`
}

let patches: Record<string, unknown>[]
let me: Record<string, unknown>

beforeEach(() => {
  patches = []
  localStorage.clear()
  localStorage.setItem('tc_access', adminToken())
  me = {
    full_name: 'Ana Gómez',
    email: 'ana@finca.co',
    role: 'admin',
    phone: '300 000 0000',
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
})

const open = async () => {
  const events: string[] = []
  window.addEventListener('tc:profile-updated', () => events.push('updated'))
  const onSave = vi.fn()
  render(<ProfileModal onClose={() => {}} onSave={onSave} />)
  await screen.findByDisplayValue('Gerente')
  return { events, onSave }
}

describe('ProfileModal name', () => {
  it('lets an admin edit and save the full name, and announces the profile changed', async () => {
    const { events } = await open()
    const name = screen.getByLabelText(/^Nombre completo/)
    expect(name).toBeEnabled()
    await userEvent.clear(name)
    await userEvent.type(name, 'Ana María Gómez')
    await userEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' })[0])
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0].full_name).toBe('Ana María Gómez')
    expect(events).toContain('updated')
    expect(
      screen.getByText(/Solo un administrador puede editar nombre, cargo y teléfono/),
    ).toBeInTheDocument()
  })

  it('does not save an empty name', async () => {
    await open()
    await userEvent.clear(screen.getByLabelText(/^Nombre completo/))
    expect(screen.getByText(/obligatorio|requerido/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Guardar cambios' })[0]).toBeDisabled()
    expect(patches).toHaveLength(0)
  })

  it('keeps the name locked for an operator but leaves the email editable', async () => {
    localStorage.setItem('tc_access', operatorToken())
    me.role = 'operator'
    await open()
    expect(screen.getByLabelText(/^Nombre completo/)).toBeDisabled()
    expect(screen.getByLabelText(/^Correo electrónico/)).toBeEnabled()
  })
})
