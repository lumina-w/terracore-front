import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// Google's popup cannot run here: the hook is replaced by one that "signs in" at once, and it
// records the options it was given so the scopes can be checked.
const googleOptions: { scope?: string } = {}
vi.mock('@react-oauth/google', () => ({
  useGoogleLogin: (opts: { scope?: string; onSuccess: (r: { access_token: string }) => void }) => {
    googleOptions.scope = opts.scope
    return () => opts.onSuccess({ access_token: 'google-token' })
  },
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
let googleProfile: Record<string, unknown> | undefined

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

beforeEach(() => {
  calls = []
  login.mockClear()
  googleProfile = {
    name: 'José Ángel Muñoz',
    given_name: 'José Ángel',
    family_name: 'Muñoz',
    phone: '+57 3001234567',
  }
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
          profile: googleProfile,
        })
      if (url.endsWith('/auth/register/')) return json(201, { detail: 'ok' })
      return json(200, {})
    }),
  )
})

afterEach(() => vi.unstubAllGlobals())

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/ingresar']}>
      <LoginPage />
    </MemoryRouter>,
  )

const nameField = () => screen.getByPlaceholderText('Nombre completo') as HTMLInputElement
const body = (url: string) => JSON.parse(String(calls.find((c) => c.url.endsWith(url))!.init.body))

async function chooseDocType(label: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Tipo de documento' }))
  await userEvent.click(screen.getByRole('button', { name: label }))
}

describe('Google onboarding prefill', () => {
  it('asks Google for the phone scope next to the basic ones', async () => {
    renderPage()
    expect(googleOptions.scope).toContain('openid')
    expect(googleOptions.scope).toContain('email')
    expect(googleOptions.scope).toContain('profile')
    expect(googleOptions.scope).toContain('https://www.googleapis.com/auth/user.phonenumbers.read')
  })

  it('fills the name and the phone with the dial code that Google returned', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))

    await waitFor(() => expect(nameField()).toHaveValue('José Ángel Muñoz'))
    expect(screen.getByRole('button', { name: /Colombia \+57/ })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('300 000 0000')).toHaveValue('3001234567')
  })

  it('leaves the phone empty when Google has none, and keeps the login working', async () => {
    googleProfile = { name: 'Ana Gómez', phone: null }
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))

    await waitFor(() => expect(nameField()).toHaveValue('Ana Gómez'))
    expect(screen.getByPlaceholderText('300 000 0000')).toHaveValue('')
    expect(screen.getByRole('button', { name: /continuar/i })).toBeDisabled()
  })

  it('works when the answer carries no profile at all', async () => {
    googleProfile = undefined
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))

    await waitFor(() => expect(screen.getByText('Completa tu perfil')).toBeInTheDocument())
    expect(nameField()).toHaveValue('')
  })

  it('requires the name: marked with the asterisk, blocks Continuar and says why', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))
    await waitFor(() => expect(nameField()).toHaveValue('José Ángel Muñoz'))

    const label = screen.getByText('Nombre completo', { selector: 'label' })
    expect(label).toHaveTextContent('*')

    await userEvent.clear(nameField())
    await userEvent.tab()
    expect(await screen.findByText('Escribe tu nombre completo.')).toBeInTheDocument()
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    expect(screen.getByRole('button', { name: /continuar/i })).toBeDisabled()
  })

  it('sends the name, the phone and the document type with the profile', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))
    await waitFor(() => expect(nameField()).toHaveValue('José Ángel Muñoz'))
    await chooseDocType('Cédula de extranjería')
    await userEvent.type(screen.getByPlaceholderText(/AB123456/), 'AB12345')
    await userEvent.type(
      screen.getByPlaceholderText('Ej. Capataz, Veterinario'),
      'Gerente de Producción',
    )
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await userEvent.type(
      await screen.findByPlaceholderText('Hacienda La Esperanza S.A.S.'),
      'Peñuela & Hijos S.A.S.',
    )
    await userEvent.type(screen.getByPlaceholderText('900123456-7'), '900123456-7')
    await userEvent.type(screen.getByPlaceholderText('Calle, ciudad'), 'Cra 45 # 12-30, Medellín')
    await userEvent.click(screen.getByRole('button', { name: /empezar/i }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('acc', 'ref'))
    expect(body('/auth/users/me/')).toMatchObject({
      full_name: 'José Ángel Muñoz',
      phone: '+57 3001234567',
      documento: 'AB12345',
      documento_tipo: 'CE',
      position: 'Gerente de Producción',
      nombre_legal: 'Peñuela & Hijos S.A.S.',
      company_direction: 'Cra 45 # 12-30, Medellín',
    })
  })
})

describe('Volver al paso anterior', () => {
  it('Google onboarding: coming back keeps what was typed and the step is fully styled', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))
    await waitFor(() => expect(nameField()).toHaveValue('José Ángel Muñoz'))
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.type(screen.getByPlaceholderText('Ej. Capataz, Veterinario'), 'Capataz')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await screen.findByPlaceholderText('Hacienda La Esperanza S.A.S.')
    await userEvent.click(screen.getByRole('button', { name: /volver/i }))

    expect(nameField()).toHaveValue('José Ángel Muñoz')
    expect(screen.getByPlaceholderText('300 000 0000')).toHaveValue('3001234567')
    expect(screen.getByPlaceholderText('Ej. 1032000000')).toHaveValue('1032000000')
    const next = screen.getByRole('button', { name: /continuar/i })
    expect(next).toBeEnabled()
    expect(next.className).toContain('bg-primary')
    expect(next.className).toContain('rounded-[10px]')
  })

  it('manual signup: step 3 -> 2 -> 1 keeps the values and the buttons keep their classes', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /crea tu cuenta/i }))
    await userEvent.type(screen.getByPlaceholderText('María González'), 'José Ángel Muñoz')
    await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'jose@finca.co')
    const [pw, confirm] = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]'),
    )
    await userEvent.type(pw, 'Passw0rd!x9')
    await userEvent.type(confirm, 'Passw0rd!x9')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await userEvent.type(screen.getByPlaceholderText('300 000 0000'), '3001234567')
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.type(screen.getByPlaceholderText('Administrador, Capataz…'), 'Gerente')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await userEvent.type(
      screen.getByPlaceholderText('Agropecuaria La Esperanza S.A.S.'),
      'Finca Uno',
    )

    await userEvent.click(screen.getByText('Volver al paso anterior'))
    expect(screen.getByPlaceholderText('300 000 0000')).toHaveValue('3001234567')
    await userEvent.click(screen.getByText('Volver al paso anterior'))
    expect(screen.getByPlaceholderText('María González')).toHaveValue('José Ángel Muñoz')
    const next = screen.getByRole('button', { name: /continuar/i })
    expect(next).toBeEnabled()
    expect(next.className).toContain('bg-primary')
    expect(screen.getByRole('button', { name: 'Google' }).className).toContain('border-border')

    await userEvent.click(next)
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    expect(screen.getByPlaceholderText('Agropecuaria La Esperanza S.A.S.')).toHaveValue('Finca Uno')
    // Terms checkbox and its links are back with their styles.
    const terms = screen.getAllByRole('link', { name: 'Términos' })[0]
    expect(terms.className).toContain('text-accent')
  })
})

describe('manual signup', () => {
  it('requires the name with an asterisk and a message', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /crea tu cuenta/i }))
    const label = screen.getByText('Nombre completo', { selector: 'label' })
    expect(label).toHaveTextContent('*')
    await userEvent.click(screen.getByPlaceholderText('María González'))
    await userEvent.tab()
    expect(await screen.findByText('Escribe tu nombre completo.')).toBeInTheDocument()
  })

  it('accepts accents in the free-text fields and sends dial code and document type', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /crea tu cuenta/i }))
    await userEvent.type(screen.getByPlaceholderText('María González'), 'José Ángel Muñoz')
    await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'jose@finca.co')
    const [pw, confirm] = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]'),
    )
    await userEvent.type(pw, 'Passw0rd!x9')
    await userEvent.type(confirm, 'Passw0rd!x9')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    await userEvent.type(screen.getByPlaceholderText('300 000 0000'), '3001234567')
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '10a32000777')
    expect(screen.getByPlaceholderText('Ej. 1032000000')).toHaveValue('1032000777')
    await userEvent.type(
      screen.getByPlaceholderText('Administrador, Capataz…'),
      'Gerente de Producción',
    )
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    await userEvent.type(
      screen.getByPlaceholderText('Agropecuaria La Esperanza S.A.S.'),
      'Peñuela & Hijos S.A.S.',
    )
    await userEvent.type(screen.getByPlaceholderText('900123456-7'), '900123456-7')
    await userEvent.type(
      screen.getByPlaceholderText('Vereda El Progreso, km 3'),
      'Cra 45 # 12-30, Medellín',
    )
    await userEvent.click(screen.getByRole('checkbox', { name: /acepto los términos/i }))
    await userEvent.click(screen.getByRole('button', { name: /crear mi cuenta/i }))

    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/auth/register/'))).toBe(true))
    expect(body('/auth/register/')).toMatchObject({
      full_name: 'José Ángel Muñoz',
      phone: '+57 3001234567',
      documento: '1032000777',
      documento_tipo: 'CC',
      position: 'Gerente de Producción',
      farm_name: 'Peñuela & Hijos S.A.S.',
      company_direction: 'Cra 45 # 12-30, Medellín',
      // The checkbox "Acepto los Términos y la Política de privacidad" ticked above.
      accept_terms: true,
    })
  })

  it('does not let a phone of the wrong length through step 2', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /crea tu cuenta/i }))
    await userEvent.type(screen.getByPlaceholderText('María González'), 'Ana Gómez')
    await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'ana@finca.co')
    const [pw, confirm] = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]'),
    )
    await userEvent.type(pw, 'Passw0rd!x9')
    await userEvent.type(confirm, 'Passw0rd!x9')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    await userEvent.type(screen.getByPlaceholderText('300 000 0000'), '30012')
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.type(screen.getByPlaceholderText('Administrador, Capataz…'), 'Gerente')
    expect(screen.getByText(/En Colombia el teléfono lleva/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continuar/i })).toBeDisabled()
  })

  it('has no "Recordarme" box: the session is always kept', () => {
    renderPage()
    expect(screen.queryByText('Recordarme')).toBeNull()
  })
})

describe('license and referral code fields', () => {
  it('shows both in the last manual step, with a help tip each, also after going back', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: /crea tu cuenta/i }))
    await userEvent.type(screen.getByPlaceholderText('María González'), 'Ana Gómez')
    await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'ana@finca.co')
    const [pw, confirm] = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]'),
    )
    await userEvent.type(pw, 'Passw0rd!x9')
    await userEvent.type(confirm, 'Passw0rd!x9')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await userEvent.type(screen.getByPlaceholderText('300 000 0000'), '3001234567')
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.type(screen.getByPlaceholderText('Administrador, Capataz…'), 'Gerente')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    const check = async () => {
      expect(screen.getByPlaceholderText('Ej: DANI')).toBeInTheDocument()
      expect(screen.getByPlaceholderText('Si ya compraste un plan')).toBeInTheDocument()
      const licenseTip = screen.getByRole('button', { name: /Más información: Código de licencia/ })
      fireEvent.click(licenseTip)
      expect(screen.getByRole('tooltip')).toHaveTextContent(/reemplaza la prueba gratuita/)
      fireEvent.click(licenseTip)
      fireEvent.click(screen.getByRole('button', { name: /Más información: Código de referido/ }))
      expect(screen.getByRole('tooltip')).toHaveTextContent(/no cambia tu precio/)
      expect(screen.getByRole('tooltip')).toHaveTextContent(/una vez/)
    }
    await check()
    await userEvent.click(screen.getByText('Volver al paso anterior'))
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))
    await check()
  })

  it('shows both in the Google onboarding second step, with their tips', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Google' }))
    await waitFor(() => expect(nameField()).toHaveValue('José Ángel Muñoz'))
    await chooseDocType('Cédula de ciudadanía')
    await userEvent.type(screen.getByPlaceholderText('Ej. 1032000000'), '1032000000')
    await userEvent.type(screen.getByPlaceholderText('Ej. Capataz, Veterinario'), 'Capataz')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    expect(await screen.findByPlaceholderText('Ej: DANI')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Si ya compraste un plan')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Más información: Código de licencia/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Más información: Código de referido/ }),
    ).toBeInTheDocument()
  })
})
