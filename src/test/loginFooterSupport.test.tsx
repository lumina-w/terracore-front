import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The Google button needs its provider; the login itself is not what is tested.
vi.mock('@react-oauth/google', () => ({ useGoogleLogin: () => vi.fn() }))

vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: null,
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))

import { LoginPage } from '@/features/auth/login-page'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('LoginPage footer', () => {
  it('points "Soporte" at a channel the landing really has, not at a /soporte/ page', () => {
    renderLogin()

    const support = screen.getByRole('link', { name: 'Soporte' })

    // terracoreapp.co has no /soporte/ page (its pages are the landing, terminos,
    // privacidad, habeas-data and 404). The WhatsApp in the landing footer is
    // the channel it does have.
    expect(support).toHaveAttribute('href', 'https://wa.me/573108283088')
    expect(support.getAttribute('href')).not.toContain('/soporte')
    expect(support).toHaveAttribute('target', '_blank')
  })

  it('keeps the legal links of the footer', () => {
    renderLogin()

    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/privacidad/',
    )
    expect(screen.getByRole('link', { name: 'Términos' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/terminos/',
    )
  })
})

describe('LoginPage sign-up copy', () => {
  it('asks to repeat the password with "tú"', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: /crea tu cuenta/i }))

    expect(screen.getByPlaceholderText('Repite la contraseña')).toBeInTheDocument()
  })
})
