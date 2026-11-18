import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
import { forgotPasswordUser, loginUser, registerUser, confirmEmail } from '@/services/auth'
import { normalizeEmail } from '@/lib/email'

type Call = { url: string; init: RequestInit }
let calls: Call[]
let loginAnswer: () => Response

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const bare = (status: number) => new Response('<html></html>', { status })
const sent = (suffix: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(suffix))!.init.body))

beforeEach(() => {
  calls = []
  loginAnswer = () => json(400, { detail: 'Credenciales inválidas.' })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/auth/login/')) return loginAnswer()
      return json(200, { detail: 'ok' })
    }),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('login error messages', () => {
  it('shows a clear message for the bare 503 that nginx answers when it cuts the login', async () => {
    loginAnswer = () => bare(503)
    await expect(loginUser('a@b.co', 'x')).rejects.toThrow(/Demasiados intentos/)
  })

  it('shows the same message for a 429, ignoring the English-ish DRF text', async () => {
    loginAnswer = () => json(429, { detail: 'Solicitud fue regulada (throttled).' })
    await expect(loginUser('a@b.co', 'x')).rejects.toThrow(/Demasiados intentos/)
  })

  it('keeps "Error del servidor" for a real 500', async () => {
    loginAnswer = () => bare(500)
    await expect(loginUser('a@b.co', 'x')).rejects.toThrow('Error del servidor. Intenta más tarde.')
  })
})

describe('email normalization', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Ana.Perez@Finca.CO ')).toBe('ana.perez@finca.co')
  })

  it('sends the lowercase email in login, signup, confirmation and recovery', async () => {
    await loginUser(' Ana@Finca.co ', 'pw').catch(() => undefined)
    await registerUser('Ana', 'Ana@Finca.co', 'pw', 'Finca')
    await confirmEmail('Ana@Finca.co', '123456')
    await forgotPasswordUser('Ana@Finca.co')

    expect(sent('/auth/login/').email).toBe('ana@finca.co')
    expect(sent('/auth/register/').email).toBe('ana@finca.co')
    expect(sent('/auth/confirm-email/').email).toBe('ana@finca.co')
    expect(sent('/auth/forgot-password/').email).toBe('ana@finca.co')
  })
})

describe('login of an account that was never confirmed', () => {
  it('offers the way back to the code screen after a failed login, and back to the login', async () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: /ingresa tu código/i })).toBeNull()

    await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'Ana@Finca.co')
    await userEvent.type(screen.getByPlaceholderText('Mínimo 10 caracteres'), 'whatever-1234')
    await userEvent.click(screen.getByRole('button', { name: /entrar a terracore/i }))

    await userEvent.click(await screen.findByRole('button', { name: /ingresa tu código/i }))
    expect(await screen.findByText('Confirma tu correo')).toBeInTheDocument()
    expect(screen.getByText('Ana@Finca.co')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /reenviar/i }))
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith('/resend-confirmation/'))).toBe(true),
    )
    expect(sent('/resend-confirmation/').email).toBe('ana@finca.co')

    await userEvent.click(screen.getByRole('button', { name: /volver al inicio de sesión/i }))
    expect(await screen.findByRole('button', { name: /entrar a terracore/i })).toBeInTheDocument()
  })
})
