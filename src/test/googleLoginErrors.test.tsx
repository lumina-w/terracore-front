import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The popup cannot run here: the hook "signs in" at once, so the page posts
// the token to /auth/google/ and shows whatever that answer says.
vi.mock('@react-oauth/google', () => ({
  useGoogleLogin: (opts: { onSuccess: (r: { access_token: string }) => void }) => () =>
    opts.onSuccess({ access_token: 'google-token' }),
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
}))

import { LoginPage } from '@/features/auth/login-page'

let googleAnswer: () => Response

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/auth/google/') ? googleAnswer() : json(404, {}),
    ),
  )
})
afterEach(() => vi.unstubAllGlobals())

async function signInWithGoogle() {
  render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Google' }))
}

describe('Google login errors', () => {
  it('shows the real reason, not the generic field summary', async () => {
    googleAnswer = () =>
      json(400, {
        detail: 'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.',
        errors: {
          access_token: ['Tu email de Google no está verificado. Verifícalo e intenta de nuevo.'],
        },
      })
    await signInWithGoogle()
    expect(
      await screen.findByText(
        'Tu email de Google no está verificado. Verifícalo e intenta de nuevo.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Hay errores en los campos/)).not.toBeInTheDocument()
  })

  it('reads a server error with no JSON body as a server error, not a connection one', async () => {
    googleAnswer = () => new Response('<html></html>', { status: 502 })
    await signInWithGoogle()
    expect(await screen.findByText('Error del servidor. Intenta más tarde.')).toBeInTheDocument()
    expect(screen.queryByText('Error de conexión con Google.')).not.toBeInTheDocument()
  })
})
