import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// Google's popup cannot run here: the hook is replaced by one that "signs in"
// at once, so the page goes through its real is_new_user onboarding.
vi.mock('@react-oauth/google', () => ({
  useGoogleLogin: (opts: { onSuccess: (r: { access_token: string }) => void }) => () =>
    opts.onSuccess({ access_token: 'google-token' }),
}))

const login = vi.fn()
vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: null,
    login,
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))

import { LoginPage } from '@/features/auth/login-page'

type Call = { url: string; init: RequestInit }
let calls: Call[]
let referralReplies: Response[]

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  calls = []
  login.mockClear()
  referralReplies = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/auth/google/'))
        return json(200, {
          access: 'acc',
          refresh: 'ref',
          is_new_user: true,
          profile: { name: 'Ana Gómez', phone: null },
        })
      if (url.endsWith('/auth/users/me/')) return json(200, {})
      if (url.endsWith('/billing/referral/')) return referralReplies.shift() ?? json(200, {})
      return json(404, {})
    }),
  )
})

afterEach(() => vi.unstubAllGlobals())

async function reachStep2() {
  render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Google' }))
  await userEvent.type(await screen.findByPlaceholderText('300 000 0000'), '3001234567')
  await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
  await userEvent.click(screen.getByRole('button', { name: 'Cédula de ciudadanía' }))
  await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
  await userEvent.type(screen.getByPlaceholderText('Ej. Capataz, Veterinario'), 'Capataz')
  await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
  await userEvent.type(
    await screen.findByPlaceholderText('Hacienda La Esperanza S.A.S.'),
    'Finca Uno',
  )
  await userEvent.type(screen.getByPlaceholderText('900123456-7'), '900123456-7')
  await userEvent.type(screen.getByPlaceholderText('Calle, ciudad'), 'Calle 1 # 2-3')
}

const referralCalls = () => calls.filter((c) => c.url.endsWith('/billing/referral/'))

describe('Google onboarding referral code', () => {
  it('saves the code with the pending token after the profile', async () => {
    await reachStep2()
    await userEvent.type(screen.getByPlaceholderText('Ej: DANI'), 'dani')
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('acc', 'ref'))
    const urls = calls.map((c) => c.url)
    expect(urls.findIndex((u) => u.endsWith('/auth/users/me/'))).toBeLessThan(
      urls.findIndex((u) => u.endsWith('/billing/referral/')),
    )
    expect(referralCalls()).toHaveLength(1)
    const init = referralCalls()[0].init
    expect(JSON.parse(String(init.body))).toEqual({ referral_code: 'DANI' })
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer acc')
  })

  it('makes no call when the field is left empty', async () => {
    await reachStep2()
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    await waitFor(() => expect(login).toHaveBeenCalled())
    expect(referralCalls()).toHaveLength(0)
  })

  it('shows an invalid code, and lets the user fix it without repeating the call that worked', async () => {
    referralReplies = [
      json(400, { detail: 'Código de referido inválido.' }),
      json(200, { detail: 'ok', referral_code: 'LUZ' }),
    ]
    await reachStep2()
    await userEvent.type(screen.getByPlaceholderText('Ej: DANI'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    expect(await screen.findByText(/código de referido inválido/i)).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()

    const field = screen.getByPlaceholderText('Ej: DANI')
    await userEvent.clear(field)
    await userEvent.type(field, 'luz')
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('acc', 'ref'))
    expect(referralCalls()).toHaveLength(2)
    expect(JSON.parse(String(referralCalls()[1].init.body))).toEqual({ referral_code: 'LUZ' })
  })

  it('lets the user leave the field empty after a refusal and continue', async () => {
    referralReplies = [json(400, { detail: 'Código de referido inválido.' })]
    await reachStep2()
    await userEvent.type(screen.getByPlaceholderText('Ej: DANI'), 'nope')
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))
    await screen.findByText(/código de referido inválido/i)

    await userEvent.clear(screen.getByPlaceholderText('Ej: DANI'))
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('acc', 'ref'))
    expect(referralCalls()).toHaveLength(1)
  })
})
