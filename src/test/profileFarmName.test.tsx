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

beforeEach(() => {
  patches = []
  localStorage.clear()
  localStorage.setItem('tc_access', adminToken())
  vi.mocked(fetchWithAuth).mockReset()
  vi.mocked(fetchWithAuth).mockImplementation(async (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/auth/users/me/')) return { ok: false, status: 404 } as Response
    if (init?.method === 'PATCH') {
      patches.push(JSON.parse(String(init.body)))
      return json({})
    }
    // A Google-created account: the backend sends an empty company name.
    return json({
      full_name: 'Ana Gómez',
      email: 'ana@gmail.com',
      role: 'admin',
      position: 'Gerente',
      farm_name: '',
      nit: '',
      company_direction: '',
    })
  })
})

describe('ProfileModal company name', () => {
  it('does not save personal changes from the business tab', async () => {
    render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
    const name = await screen.findByLabelText(/^Nombre completo/)
    await userEvent.clear(name)
    await userEvent.type(name, 'Ana María Gómez')
    await userEvent.click(screen.getByRole('button', { name: /Empresarial/ }))

    expect(screen.getByRole('button', { name: /Guardar cambios/ })).toBeDisabled()
    expect(patches).toHaveLength(0)
  })

  it('shows it empty (not the user name, not the placeholder as a value) and saves with it empty', async () => {
    render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
    await screen.findByDisplayValue('Gerente')
    await userEvent.click(screen.getByRole('button', { name: /Empresarial/ }))

    const farm = screen.getByLabelText('Nombre de la finca / empresa')
    expect(farm).toHaveValue('')
    expect(farm).not.toHaveValue('Ana Gómez')
    expect(farm).not.toHaveValue('Hacienda El Encanto')

    await userEvent.type(screen.getByPlaceholderText('900123456-7'), '900123456-8')
    await userEvent.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0]).toMatchObject({ nit: '900123456-8', farm_name: '' })
  })
})
