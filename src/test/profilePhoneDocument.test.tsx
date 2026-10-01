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
  render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
  await screen.findByDisplayValue('Gerente')
}

describe('ProfileModal phone and document', () => {
  it('shows an old phone without dial code, editable, and saves other fields without rewriting it', async () => {
    await open()
    expect(screen.getByRole('button', { name: /Colombia \+57/ })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('300 000 0000')).toHaveValue('3000000000')

    const position = screen.getByDisplayValue('Gerente')
    await userEvent.clear(position)
    await userEvent.type(position, 'Gerente de Producción')
    const save = screen.getAllByRole('button', { name: 'Guardar cambios' })[0]
    expect(save).toBeEnabled()
    await userEvent.click(save)

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0].phone).toBe('300 000 0000')
    expect(patches[0].position).toBe('Gerente de Producción')
  })

  it('saves a new phone with its dial code and the document with its type', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: /Código de país/ }))
    await userEvent.type(screen.getByLabelText('Buscar país o código'), 'mex')
    await userEvent.click(screen.getByRole('option', { name: /México/ }))
    const phone = screen.getByPlaceholderText('Número')
    await userEvent.clear(phone)
    await userEvent.type(phone, '5512345678')

    await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cédula de ciudadanía' }))
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000777')

    await userEvent.click(screen.getAllByRole('button', { name: 'Guardar cambios' })[0])
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toMatchObject({
      phone: '+52 5512345678',
      documento: '1032000777',
      documento_tipo: 'CC',
    })
  })

  it('offers only the two document types', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
    const labels = screen
      .getAllByRole('button')
      .map((b) => b.textContent)
      .filter((t) => t?.startsWith('Cédula'))
    expect(labels).toEqual(['Cédula de ciudadanía', 'Cédula de extranjería'])
  })

  it('blocks a document that does not fit its type and a phone of the wrong length', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cédula de ciudadanía' }))
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '123')
    expect(screen.getByText(/ciudadanía lleva de 5 a 12 dígitos/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Guardar cambios' })[0]).toBeDisabled()

    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '45678')
    const phone = screen.getByPlaceholderText('300 000 0000')
    await userEvent.clear(phone)
    await userEvent.type(phone, '300')
    expect(screen.getByText(/En Colombia el teléfono lleva/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Guardar cambios' })[0]).toBeDisabled()
  })
})
