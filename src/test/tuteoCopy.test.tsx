import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The app speaks to the user with "tú" (CLAUDE.md of the backend, "Mensajes:
// español, segunda persona singular"). These render the screens that used the
// voseo and look at what the user reads.

// DBInitGate is the first screen of a device that has never synced and has no
// network. The rest of App.tsx around it is irrelevant here.
vi.mock('@/hooks/useDBInit', () => ({
  useDBInit: () => ({ status: 'offline-no-data', error: null }),
}))

vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: null,
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import App from '@/App'
import { ActivateLicenseModal } from '@/components/shared/ActivateLicenseModal'
import { ResetPasswordPage } from '@/features/auth/reset-password-page'
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DBInitGate offline-with-no-data screen', () => {
  it('asks the user to connect with "tú"', () => {
    window.history.pushState({}, '', '/ingresar')
    render(<App />)

    expect(screen.getByText(/Necesitas conectarte a internet la primera vez/)).toBeInTheDocument()
  })
})

describe('ActivateLicenseModal', () => {
  it('asks for the code with "tú"', () => {
    render(<ActivateLicenseModal onClose={() => {}} onSuccess={() => {}} />)

    expect(screen.getByText(/Ingresa el código de licencia que recibiste/)).toBeInTheDocument()
  })

  it('tells the user to try again with "tú" when the connection fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    )
    const user = userEvent.setup()
    render(<ActivateLicenseModal onClose={() => {}} onSuccess={() => {}} />)

    await user.type(screen.getByPlaceholderText(/A1B2C3D4/), 'ABCDEFGH1234')
    await user.click(screen.getByRole('button', { name: 'Activar plan' }))

    expect(await screen.findByText('Error de conexión. Intenta de nuevo.')).toBeInTheDocument()
  })
})

describe('password screens', () => {
  it('ResetPasswordPage speaks to the user with "tú"', () => {
    render(
      <MemoryRouter initialEntries={['/reset-password?token=t']}>
        <ResetPasswordPage />
      </MemoryRouter>,
    )

    expect(screen.getByText(/Ingresa tu nueva contraseña/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Repite la contraseña')).toBeInTheDocument()
  })

  it('ChangePasswordPage asks to repeat the password with "tú"', () => {
    render(
      <MemoryRouter initialEntries={['/cambiar-clave']}>
        <ChangePasswordPage />
      </MemoryRouter>,
    )

    expect(screen.getByPlaceholderText('Repite la contraseña')).toBeInTheDocument()
  })
})
