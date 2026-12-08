import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  fetchAllPages: vi.fn(),
  changePassword: vi.fn(),
}))

import { changePassword, fetchWithAuth } from '@/services/auth'
import { ProfileModal } from '@/components/shared/ProfileModal'

function fill(inputs: HTMLElement[], current: string, next: string) {
  fireEvent.change(inputs[0], { target: { value: current } })
  fireEvent.change(inputs[1], { target: { value: next } })
  fireEvent.change(inputs[2], { target: { value: next } })
}

// Re-queried on every use: the disabled button sits inside its tooltip and the
// enabled one does not, so React swaps the node when the form becomes valid.
const saveButton = () => screen.getByRole('button', { name: 'Guardar cambios' })

// Only the profile answers; the plan status request keeps failing like in the other tests.
function mockMe(me: Record<string, unknown>) {
  vi.mocked(fetchWithAuth).mockImplementation(async (url) =>
    String(url).includes('/auth/users/me/')
      ? ({ ok: true, status: 200, json: async () => me } as Response)
      : ({ ok: false, status: 404 } as Response),
  )
}

describe('ProfileModal password tab', () => {
  beforeEach(() => {
    vi.mocked(fetchWithAuth).mockResolvedValue({ ok: false, status: 404 } as Response)
    vi.mocked(changePassword).mockReset()
    vi.mocked(changePassword).mockResolvedValue({ detail: 'ok' })
  })

  it('applies the backend rule and changes the password through the shared POST', async () => {
    const onSave = vi.fn()
    render(<ProfileModal onClose={() => {}} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contraseña' }))
    const inputs = screen.getAllByPlaceholderText('••••••••')

    // The old profile rule (8 characters and a digit) is not enough.
    fill(inputs, 'Actual-2026x', 'Abcdef1!')
    expect(saveButton()).toBeDisabled()
    expect(screen.getByText('10 caracteres o más')).toBeInTheDocument()

    fill(inputs, 'Actual-2026x', 'Nueva-Clave-2026')
    expect(saveButton()).toBeEnabled()
    fireEvent.click(saveButton())

    await waitFor(() =>
      expect(changePassword).toHaveBeenCalledWith('Actual-2026x', 'Nueva-Clave-2026'),
    )
    expect(onSave).toHaveBeenCalledWith('Contraseña actualizada')
  })

  it('shows the backend message when the change is refused', async () => {
    vi.mocked(changePassword).mockRejectedValue(new Error('Contraseña actual incorrecta.'))
    render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contraseña' }))
    fill(screen.getAllByPlaceholderText('••••••••'), 'Mala-2026xx', 'Nueva-Clave-2026')

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Contraseña actual incorrecta.')).toBeInTheDocument()
  })

  it('keeps the current-password field when the profile lacks has_usable_password', async () => {
    mockMe({ full_name: 'Ana', role: 'admin' })
    render(<ProfileModal onClose={() => {}} onSave={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contraseña' }))
    expect(await screen.findByText('Contraseña actual')).toBeInTheDocument()
    expect(screen.getAllByPlaceholderText('••••••••')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
  })

  it('creates the first password of a Google account without asking for the current one', async () => {
    mockMe({ full_name: 'Ana', role: 'admin', has_usable_password: false })
    const onSave = vi.fn()
    render(<ProfileModal onClose={() => {}} onSave={onSave} />)
    fireEvent.click(screen.getByRole('button', { name: 'Contraseña' }))
    await screen.findByRole('button', { name: 'Guardar cambios' })

    // The form starts with the current-password field and drops it once the
    // profile answer arrives, so wait for that instead of racing it.
    await waitFor(() => expect(screen.queryByText('Contraseña actual')).not.toBeInTheDocument())
    const inputs = screen.getAllByPlaceholderText('••••••••')
    expect(inputs).toHaveLength(2)
    fireEvent.change(inputs[0], { target: { value: 'Nueva-Clave-2026' } })
    fireEvent.change(inputs[1], { target: { value: 'Nueva-Clave-2026' } })
    expect(saveButton()).toBeEnabled()
    fireEvent.click(saveButton())

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith(null, 'Nueva-Clave-2026'))
    expect(onSave).toHaveBeenCalledWith('Contraseña creada')
  })
})
