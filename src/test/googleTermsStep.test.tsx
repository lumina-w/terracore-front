import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// Google's popup cannot run here: the hook is replaced by one that "signs in" at once with a
// fixed Google token, so the page runs its real requests to `/auth/google/`.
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
    termsRequired: false,
    clearTermsRequired: vi.fn(),
  }),
}))
vi.mock('@/lib/localData', async (orig) => ({
  ...(await orig<typeof import('@/lib/localData')>()),
  foreignPendingCount: vi.fn(async () => 0),
}))

import { LoginPage } from '@/features/auth/login-page'

// The backend creates an account for a Google email that has none only with the acceptance of
// the Términos: without it, it creates nothing and answers 400 `terms_required`.

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const TERMS_REQUIRED = json.bind(null, 400, {
  detail: 'Debes aceptar los Términos, la Política de privacidad y la Política de Habeas Data.',
  code: 'terms_required',
})
const CREATED = json.bind(null, 200, {
  access: 'acc',
  refresh: 'ref',
  is_new_user: true,
  terms_acceptance_required: false,
  profile: { name: 'Ana Gómez', phone: null },
})

let googleBodies: Record<string, unknown>[]
let googleReplies: (() => Response)[]

beforeEach(() => {
  googleBodies = []
  googleReplies = []
  login.mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if (String(input).endsWith('/auth/google/')) {
        googleBodies.push(JSON.parse(String(init.body)))
        const reply = googleReplies.shift()
        if (!reply) throw new Error('unexpected request to /auth/google/')
        return reply()
      }
      return json(200, {})
    }),
  )
})

afterEach(() => vi.unstubAllGlobals())

async function pressGoogle() {
  render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Google' }))
}

const step = () =>
  screen.findByRole('dialog', { name: 'Aceptar los Términos para crear la cuenta' })
const queryStep = () =>
  screen.queryByRole('dialog', { name: 'Aceptar los Términos para crear la cuenta' })

describe('creating an account with Google', () => {
  it('asks for the acceptance first, with the checkbox of the signup, and creates nothing yet', async () => {
    googleReplies = [TERMS_REQUIRED]

    await pressGoogle()

    const dialog = await step()
    expect(within(dialog).getByRole('checkbox')).not.toBeChecked()
    expect(within(dialog).getByRole('link', { name: 'Términos' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/terminos/',
    )
    expect(within(dialog).getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/privacidad/',
    )
    expect(within(dialog).getByRole('link', { name: 'Política de Habeas Data' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/habeas-data/',
    )
    expect(within(dialog).getByRole('button', { name: 'Continuar' })).toBeDisabled()
    // The first request carries no acceptance: the backend decides whether it is needed.
    expect(googleBodies).toEqual([{ access_token: 'google-token' }])
    expect(login).not.toHaveBeenCalled()
  })

  it('repeats the request with the acceptance and the same Google token, then opens the onboarding', async () => {
    googleReplies = [TERMS_REQUIRED, CREATED]
    await pressGoogle()
    const dialog = await step()

    await userEvent.click(within(dialog).getByRole('checkbox'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    await waitFor(() => expect(queryStep()).toBeNull())
    expect(googleBodies).toEqual([
      { access_token: 'google-token' },
      { access_token: 'google-token', accept_terms: true },
    ])
    // The onboarding of a new Google account, prefilled with the name Google gave.
    expect(await screen.findByDisplayValue('Ana Gómez')).toBeInTheDocument()
  })

  it('cancelling leaves no account behind: no second request, no session', async () => {
    googleReplies = [TERMS_REQUIRED]
    await pressGoogle()
    const dialog = await step()
    await userEvent.click(within(dialog).getByRole('checkbox'))

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(queryStep()).toBeNull()
    expect(googleBodies).toHaveLength(1)
    expect(login).not.toHaveBeenCalled()
    expect(localStorage.getItem('tc_access')).toBeNull()
    // Still on the login screen, ready to try again.
    expect(screen.getByRole('button', { name: 'Google' })).toBeEnabled()
  })

  it('starts unchecked again when the step is opened a second time', async () => {
    googleReplies = [TERMS_REQUIRED, TERMS_REQUIRED]
    await pressGoogle()
    await userEvent.click(within(await step()).getByRole('checkbox'))
    await userEvent.click(within(await step()).getByRole('button', { name: 'Cancelar' }))

    await userEvent.click(screen.getByRole('button', { name: 'Google' }))

    expect(within(await step()).getByRole('checkbox')).not.toBeChecked()
  })

  it('says so when the Google token ran out while the step was open, and creates nothing', async () => {
    googleReplies = [
      TERMS_REQUIRED,
      () =>
        json(400, {
          detail: 'Hay errores en los campos enviados.',
          errors: { access_token: ['Token de Google inválido.'] },
        }),
    ]
    await pressGoogle()
    const dialog = await step()
    await userEvent.click(within(dialog).getByRole('checkbox'))

    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    expect(
      await screen.findByText(
        'Tu sesión de Google venció y no creamos la cuenta. Vuelve a entrar con Google.',
      ),
    ).toBeInTheDocument()
    expect(queryStep()).toBeNull()
    expect(login).not.toHaveBeenCalled()
  })

  it('closes the step and reports a lost connection on the second request', async () => {
    googleReplies = [
      TERMS_REQUIRED,
      () => {
        throw new TypeError('Failed to fetch')
      },
    ]
    await pressGoogle()
    const dialog = await step()
    await userEvent.click(within(dialog).getByRole('checkbox'))

    await userEvent.click(within(dialog).getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByText('Error de conexión con Google.')).toBeInTheDocument()
    expect(queryStep()).toBeNull()
  })
})

describe('signing in with Google to an account that already exists', () => {
  it('goes straight in: no acceptance step, one request', async () => {
    googleReplies = [
      () =>
        json(200, {
          access: 'acc',
          refresh: 'ref',
          is_new_user: false,
          terms_acceptance_required: true,
          profile: {},
        }),
    ]

    await pressGoogle()

    await waitFor(() => expect(login).toHaveBeenCalledWith('acc', 'ref'))
    expect(queryStep()).toBeNull()
    expect(googleBodies).toEqual([{ access_token: 'google-token' }])
  })

  it('works against an older backend that creates the account without asking', async () => {
    googleReplies = [
      () =>
        json(200, {
          access: 'acc',
          refresh: 'ref',
          is_new_user: true,
          profile: { name: 'Ana Gómez', phone: null },
        }),
    ]

    await pressGoogle()

    expect(await screen.findByDisplayValue('Ana Gómez')).toBeInTheDocument()
    expect(queryStep()).toBeNull()
  })
})
