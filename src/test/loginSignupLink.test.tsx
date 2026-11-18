import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@react-oauth/google', () => ({ useGoogleLogin: () => () => undefined }))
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

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('login page entry tab', () => {
  it('opens on the signup tab from the landing trial link', () => {
    renderAt('/ingresar?registro')
    expect(screen.getByRole('heading', { level: 1, name: 'Crea tu cuenta' })).toBeInTheDocument()
  })

  it('opens on the login tab otherwise', () => {
    renderAt('/ingresar')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bienvenid@ de vuelta' }),
    ).toBeInTheDocument()
  })
})
