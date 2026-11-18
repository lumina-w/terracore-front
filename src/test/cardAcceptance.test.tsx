import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/**
 * Saving a card asks the payer to accept Wompi's two documents first (terms
 * and conditions, and the authorization to process personal data), and their
 * tokens travel to the backend with the card token. Wompi is a mock here: no
 * request leaves the test.
 */

vi.mock('@/hooks/useRole', () => ({ useRole: vi.fn() }))
const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))
const wompi = vi.hoisted(() => ({ tokenizeCard: vi.fn(), fetchAcceptanceTokens: vi.fn() }))
vi.mock('@/lib/wompi', () => wompi)

import { ACCEPTANCE_MAX_AGE_MS, CardForm } from '@/components/billing/CardForm'
import { PaymentMethodSection } from '@/components/billing/PaymentMethodSection'
import { NEEDS_CONNECTION_TITLE } from '@/components/shared/NeedsConnectionModal'
import { useRole } from '@/hooks/useRole'
import type { BillingStatus } from '@/hooks/useBilling'

const TOKENS = {
  terms: { token: 'terms-token', permalink: 'https://wompi.co/terminos.pdf' },
  personalData: { token: 'personal-data-token', permalink: 'https://wompi.com/datos.pdf' },
}

const json = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body }) as Response

const termsBox = () => screen.findByRole('checkbox', { name: /términos y condiciones de Wompi/i })
const personalDataBox = () =>
  screen.findByRole('checkbox', { name: /tratamiento de mis datos personales/i })
const saveButton = () => screen.getByRole('button', { name: /Guardar cambios/ })

async function fillCard() {
  await userEvent.type(screen.getByLabelText('Número de tarjeta'), '4242424242424242')
  await userEvent.type(screen.getByLabelText('Nombre del titular'), 'José Pérez')
  await userEvent.type(screen.getByLabelText('Vencimiento'), '0828')
  await userEvent.type(screen.getByLabelText('CVV'), '123')
}

async function acceptBoth() {
  await userEvent.click(await termsBox())
  await userEvent.click(await personalDataBox())
}

function asRole(isAdmin: boolean) {
  vi.mocked(useRole).mockReturnValue({
    role: isAdmin ? 'admin' : 'operator',
    currentUserName: null,
    currentUserId: null,
    isAdmin,
    canWrite: true,
    canDelete: isAdmin,
    canExport: true,
    canImport: isAdmin,
  })
}

beforeEach(() => {
  fetchWithAuth.mockReset()
  wompi.tokenizeCard.mockReset()
  wompi.fetchAcceptanceTokens.mockReset()
  wompi.fetchAcceptanceTokens.mockResolvedValue(TOKENS)
  wompi.tokenizeCard.mockResolvedValue({ token: 'tok_test_1', last_four: '4242', brand: 'VISA' })
  fetchWithAuth.mockResolvedValue(json({ last_four: '4242', card_brand: 'VISA' }, true, 201))
  asRole(true)
})
afterEach(() => vi.restoreAllMocks())

describe('the documents of Wompi in the card form', () => {
  it('loads the acceptance tokens when the form opens', async () => {
    render(<CardForm onSuccess={() => {}} />)

    await termsBox()
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(1)
  })

  it('shows two checkboxes, unchecked by default, each with a link to its document', async () => {
    render(<CardForm onSuccess={() => {}} />)

    expect(await termsBox()).not.toBeChecked()
    expect(await personalDataBox()).not.toBeChecked()

    const terms = screen.getByRole('link', { name: 'términos y condiciones de Wompi' })
    expect(terms).toHaveAttribute('href', TOKENS.terms.permalink)
    const personalData = screen.getByRole('link', {
      name: 'autorización para el tratamiento de mis datos personales',
    })
    expect(personalData).toHaveAttribute('href', TOKENS.personalData.permalink)
    for (const link of [terms, personalData]) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it('keeps the save button disabled until both documents are accepted', async () => {
    render(<CardForm onSuccess={() => {}} />)
    await fillCard()

    expect(saveButton()).toBeDisabled()
    await userEvent.click(await termsBox())
    expect(saveButton()).toBeDisabled()
    await userEvent.click(await personalDataBox())
    expect(saveButton()).toBeEnabled()

    // Taking one acceptance back closes it again.
    await userEvent.click(await termsBox())
    expect(saveButton()).toBeDisabled()
  })

  it('keeps the save button disabled while the tokens are loading', async () => {
    let resolve: (tokens: typeof TOKENS) => void = () => {}
    wompi.fetchAcceptanceTokens.mockReturnValue(
      new Promise((done) => {
        resolve = done
      }),
    )
    render(<CardForm onSuccess={() => {}} />)

    expect(screen.getByRole('status')).toHaveTextContent('Cargando los documentos')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(saveButton()).toBeDisabled()

    resolve(TOKENS)
    expect(await termsBox()).toBeInTheDocument()
  })

  it('sends both acceptance tokens with the card token', async () => {
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)
    await fillCard()
    await acceptBoth()

    await userEvent.click(saveButton())

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(wompi.tokenizeCard).toHaveBeenCalledWith({
      number: '4242424242424242',
      exp_month: '08',
      exp_year: '28',
      cvc: '123',
      card_holder: 'José Pérez',
    })
    expect(fetchWithAuth).toHaveBeenCalledTimes(1)
    const [url, init] = fetchWithAuth.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/v1/billing/payment-method/')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({
      wompi_token: 'tok_test_1',
      last_four: '4242',
      card_brand: 'VISA',
      acceptance_token: 'terms-token',
      accept_personal_auth: 'personal-data-token',
    })
  })

  it('shows what the backend answers when the card is not saved', async () => {
    fetchWithAuth.mockResolvedValue(
      json(
        { detail: 'Tu banco no aceptó la tarjeta. Revisa los datos o usa otra tarjeta.' },
        false,
        400,
      ),
    )
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)
    await fillCard()
    await acceptBoth()

    await userEvent.click(saveButton())

    expect(await screen.findByText(/Tu banco no aceptó la tarjeta/)).toBeInTheDocument()
    expect(onSuccess).not.toHaveBeenCalled()
  })
})

describe('when the documents cannot be loaded', () => {
  it('says so, offers a retry and keeps the save button disabled', async () => {
    wompi.fetchAcceptanceTokens.mockRejectedValue(new Error('Sin conexión. Verifica tu red.'))
    render(<CardForm onSuccess={() => {}} />)

    expect(await screen.findByText(/No pudimos cargar los documentos de Wompi/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
    expect(screen.queryByRole('checkbox')).toBeNull()
    await fillCard()
    expect(saveButton()).toBeDisabled()
    expect(wompi.tokenizeCard).not.toHaveBeenCalled()
  })

  it('"Reintentar" loads them and the form can be saved', async () => {
    wompi.fetchAcceptanceTokens.mockRejectedValueOnce(new Error('falló'))
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    expect(await termsBox()).not.toBeChecked()
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/No pudimos cargar los documentos/)).toBeNull()
    await fillCard()
    await acceptBoth()
    await userEvent.click(saveButton())
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
  })

  it('a retry that fails again stays in the retry state', async () => {
    wompi.fetchAcceptanceTokens.mockRejectedValue(new Error('falló'))
    render(<CardForm onSuccess={() => {}} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))

    await waitFor(() => expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(2))
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('"Reintentar" without a connection opens the notice instead of asking Wompi', async () => {
    wompi.fetchAcceptanceTokens.mockRejectedValue(new Error('Sin conexión. Verifica tu red.'))
    render(<CardForm onSuccess={() => {}} />)
    const retry = await screen.findByRole('button', { name: 'Reintentar' })
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    await userEvent.click(retry)

    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(1)
  })
})

describe('acceptance tokens that may have expired', () => {
  const FRESH = {
    terms: { token: 'fresh-terms-token', permalink: TOKENS.terms.permalink },
    personalData: { token: 'fresh-personal-token', permalink: TOKENS.personalData.permalink },
  }

  it('a form left open asks for fresh tokens right before sending', async () => {
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)
    await fillCard()
    await acceptBoth()
    wompi.fetchAcceptanceTokens.mockResolvedValue(FRESH)
    const later = Date.now() + ACCEPTANCE_MAX_AGE_MS + 60_000
    vi.spyOn(Date, 'now').mockReturnValue(later)

    await userEvent.click(saveButton())

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(2)
    const body = JSON.parse(
      (fetchWithAuth.mock.calls[0] as [string, RequestInit])[1].body as string,
    )
    expect(body.acceptance_token).toBe('fresh-terms-token')
    expect(body.accept_personal_auth).toBe('fresh-personal-token')
  })

  it('documents that changed meanwhile have to be accepted again', async () => {
    render(<CardForm onSuccess={() => {}} />)
    await fillCard()
    await acceptBoth()
    wompi.fetchAcceptanceTokens.mockResolvedValue({
      ...FRESH,
      terms: { token: 'new-terms-token', permalink: 'https://wompi.co/terminos-2027.pdf' },
    })
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + ACCEPTANCE_MAX_AGE_MS + 60_000)

    await userEvent.click(saveButton())

    expect(await screen.findByText(/Wompi actualizó sus documentos/)).toBeInTheDocument()
    expect(await termsBox()).not.toBeChecked()
    expect(await personalDataBox()).not.toBeChecked()
    expect(screen.getByRole('link', { name: 'términos y condiciones de Wompi' })).toHaveAttribute(
      'href',
      'https://wompi.co/terminos-2027.pdf',
    )
    expect(wompi.tokenizeCard).not.toHaveBeenCalled()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('tokens loaded a moment ago are sent as they are', async () => {
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)
    await fillCard()
    await acceptBoth()

    await userEvent.click(saveButton())

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(1)
  })

  it('after a refused save, the next attempt asks for fresh tokens', async () => {
    fetchWithAuth.mockResolvedValueOnce(
      json({ detail: 'No pudimos registrar tu tarjeta.' }, false, 400),
    )
    const onSuccess = vi.fn()
    render(<CardForm onSuccess={onSuccess} />)
    await fillCard()
    await acceptBoth()
    await userEvent.click(saveButton())
    expect(await screen.findByText('No pudimos registrar tu tarjeta.')).toBeInTheDocument()
    wompi.fetchAcceptanceTokens.mockResolvedValue(FRESH)

    await userEvent.click(saveButton())

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(wompi.fetchAcceptanceTokens).toHaveBeenCalledTimes(2)
    const retried = JSON.parse(
      (fetchWithAuth.mock.calls[1] as [string, RequestInit])[1].body as string,
    )
    expect(retried.acceptance_token).toBe('fresh-terms-token')
  })
})

describe('a saved card that has no payment source', () => {
  const LEGACY = {
    has_payment_method: false,
    payment_method_needs_update: true,
    last_four: '4242',
    card_brand: 'VISA',
  } as BillingStatus

  it('asks the admin to enter the card again, in plain words', async () => {
    render(<PaymentMethodSection status={LEGACY} onChange={() => {}} />)

    expect(screen.getByText('Vuelve a ingresar tu tarjeta.')).toBeInTheDocument()
    expect(screen.getByText(/VISA terminada en 4242/)).toBeInTheDocument()
    expect(screen.getByText(/ya no se puede cobrar/)).toBeInTheDocument()
    // It is not offered as a working card (one button, the re-entry one), nor as "no card at all".
    expect(screen.getAllByRole('button', { name: /Actualizar tarjeta/ })).toHaveLength(1)
    expect(screen.queryByText(/No tienes un método de pago registrado/)).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: /Actualizar tarjeta/ }))

    expect(await screen.findByLabelText('Número de tarjeta')).toBeInTheDocument()
    expect(await termsBox()).not.toBeChecked()
  })

  it('still lets the admin remove it', () => {
    render(<PaymentMethodSection status={LEGACY} onChange={() => {}} />)

    expect(screen.getByRole('button', { name: /^Quitar$/ })).toBeEnabled()
  })

  it('tells a non-admin who can do it, without the button', () => {
    asRole(false)
    render(<PaymentMethodSection status={LEGACY} onChange={() => {}} />)

    expect(screen.getByText('Vuelve a ingresar tu tarjeta.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar tarjeta/ })).toBeNull()
    expect(
      screen.getByText('Solo un administrador puede ingresar la tarjeta de nuevo.'),
    ).toBeInTheDocument()
  })

  it('a card with a payment source shows as it always did', () => {
    render(
      <PaymentMethodSection
        status={{ ...LEGACY, has_payment_method: true, payment_method_needs_update: false }}
        onChange={() => {}}
      />,
    )

    expect(screen.getByText('•••• •••• •••• 4242')).toBeInTheDocument()
    expect(screen.queryByText('Vuelve a ingresar tu tarjeta.')).toBeNull()
  })

  it('an older saved status without the field shows as it always did', () => {
    const cached = { has_payment_method: true, last_four: '4242', card_brand: 'VISA' }
    render(<PaymentMethodSection status={cached as BillingStatus} onChange={() => {}} />)

    expect(screen.getByRole('button', { name: /Actualizar tarjeta/ })).toBeInTheDocument()
    expect(screen.queryByText('Vuelve a ingresar tu tarjeta.')).toBeNull()
  })
})
