import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage'

const changePassword = vi.fn()

vi.mock('@/services/auth', async (orig) => ({
  ...(await orig<typeof import('@/services/auth')>()),
  changePassword: (...args: unknown[]) => changePassword(...args),
}))
vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({ clearMustChangePassword: vi.fn() }),
}))

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

function fill() {
  const fields = screen.getAllByPlaceholderText(/./).filter((el) => el.tagName === 'INPUT')
  fireEvent.change(fields[0], { target: { value: 'Temporal#2026' } })
  fireEvent.change(fields[1], { target: { value: 'Nueva#Clave2026x' } })
  fireEvent.change(fields[2], { target: { value: 'Nueva#Clave2026x' } })
}

describe('ChangePasswordPage offline', () => {
  beforeEach(() => changePassword.mockReset())
  afterEach(() => setOnline(true))

  it('explains that a connection is needed and never sends the request', () => {
    setOnline(false)
    render(
      <MemoryRouter>
        <ChangePasswordPage />
      </MemoryRouter>,
    )
    expect(screen.getByText(/necesitas internet para cambiar tu contraseña/i)).toBeTruthy()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(screen.getByText('Necesitas conexión para cambiar tu contraseña')).toBeTruthy()
    expect(changePassword).not.toHaveBeenCalled()
  })
})
