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
    const submit = screen.getByRole('button', { name: 'Actualizar contraseña' })

    // The old profile rule (8 characters and a digit) is not enough.
    fill(inputs, 'Actual-2026x', 'Abcdef1!')
    expect(submit).toBeDisabled()
    expect(screen.getByText('10 caracteres o más')).toBeInTheDocument()

    fill(inputs, 'Actual-2026x', 'Nueva-Clave-2026')
    expect(submit).toBeEnabled()
    fireEvent.click(submit)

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

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }))

    expect(await screen.findByText('Contraseña actual incorrecta.')).toBeInTheDocument()
  })
})
