import { afterEach, describe, expect, it, vi } from 'vitest'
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
import { SESSION_ENDED_KEY } from '@/services/auth'

const NOTICE = /Tu sesión terminó y debes iniciar sesión de nuevo/

function renderLogin() {
  render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )
}

afterEach(() => sessionStorage.clear())

describe('login after the app ended the session', () => {
  it('says why the user is back at the login, once', () => {
    sessionStorage.setItem(SESSION_ENDED_KEY, '1')
    renderLogin()

    expect(screen.getByText(NOTICE)).toBeInTheDocument()
    expect(sessionStorage.getItem(SESSION_ENDED_KEY)).toBeNull()
  })

  it('shows nothing for a user who simply opened the login', () => {
    renderLogin()
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
  })
})
