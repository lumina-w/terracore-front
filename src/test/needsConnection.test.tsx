import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: true }) }))
const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))
const tokenize = vi.hoisted(() => vi.fn())
const acceptanceTokens = vi.hoisted(() => vi.fn())
vi.mock('@/lib/wompi', () => ({
  tokenizeCard: tokenize,
  fetchAcceptanceTokens: acceptanceTokens,
}))

import { PaymentMethodSection } from '@/components/billing/PaymentMethodSection'
import { RemovePaymentMethodModal } from '@/components/billing/RemovePaymentMethodModal'
import { ActivateLicenseModal } from '@/components/shared/ActivateLicenseModal'
import { CardForm } from '@/components/billing/CardForm'
import {
  NEEDS_CONNECTION_TEXT,
  NEEDS_CONNECTION_TITLE,
} from '@/components/shared/NeedsConnectionModal'
import type { BillingStatus } from '@/hooks/useBilling'

const WITHOUT_CARD = {
  has_payment_method: false,
  last_four: null,
  card_brand: null,
} as BillingStatus
const WITH_CARD = {
  has_payment_method: true,
  last_four: '4242',
  card_brand: 'VISA',
} as BillingStatus

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
}

beforeEach(() => {
  fetchWithAuth.mockReset()
  tokenize.mockReset()
  acceptanceTokens.mockReset()
  // The card form reads Wompi's two documents when it opens.
  acceptanceTokens.mockResolvedValue({
    terms: { token: 'terms-token', permalink: 'https://wompi.co/terminos.pdf' },
    personalData: { token: 'personal-data-token', permalink: 'https://wompi.com/datos.pdf' },
  })
})
afterEach(() => vi.restoreAllMocks())

describe('the one thing that needs the network: paying with Wompi', () => {
  it('"Agregar tarjeta" without a connection opens the notice instead of the card form', async () => {
    setOnline(false)
    render(<PaymentMethodSection status={WITHOUT_CARD} onChange={() => {}} />)

    const add = screen.getByRole('button', { name: /Agregar tarjeta/ })
    // not disabled: the notice appears when it is pressed
    expect(add).toBeEnabled()
    await userEvent.click(add)

    const dialog = await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })
    expect(dialog).toHaveTextContent(NEEDS_CONNECTION_TITLE)
    expect(dialog).toHaveTextContent(NEEDS_CONNECTION_TEXT)
    expect(screen.queryByLabelText('Número de tarjeta')).toBeNull()
  })

  it('"Entendido" closes it and nothing was sent', async () => {
    setOnline(false)
    render(<PaymentMethodSection status={WITHOUT_CARD} onChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /Agregar tarjeta/ }))

    await userEvent.click(await screen.findByRole('button', { name: 'Entendido' }))

    expect(screen.queryByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeNull()
    expect(fetchWithAuth).not.toHaveBeenCalled()
    expect(tokenize).not.toHaveBeenCalled()
  })

  it('"Actualizar tarjeta" and "Quitar" open the same notice offline', async () => {
    setOnline(false)
    render(<PaymentMethodSection status={WITH_CARD} onChange={() => {}} />)

    await userEvent.click(screen.getByRole('button', { name: /Actualizar tarjeta/ }))
    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))

    await userEvent.click(screen.getByRole('button', { name: /Quitar/ }))
    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Quitar método de pago' })).toBeNull()
  })

  it('online the buttons open the card form as they always did', async () => {
    setOnline(true)
    render(<PaymentMethodSection status={WITHOUT_CARD} onChange={() => {}} />)

    await userEvent.click(screen.getByRole('button', { name: /Agregar tarjeta/ }))

    expect(await screen.findByText('Método de pago', { selector: 'h2' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeNull()
  })

  it('a card form submitted after the connection dropped opens the notice, with no tokenizing', async () => {
    setOnline(true)
    render(<CardForm onSuccess={() => {}} onCancel={() => {}} />)
    await userEvent.type(screen.getByLabelText('Número de tarjeta'), '4242424242424242')
    // The save button opens once both documents of Wompi are accepted.
    await userEvent.click(await screen.findByRole('checkbox', { name: /términos y condiciones/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: /datos personales/ }))
    setOnline(false)

    await userEvent.click(screen.getByRole('button', { name: /Guardar|Agregar/ }))

    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    expect(tokenize).not.toHaveBeenCalled()
  })

  it('confirming "Quitar tarjeta" offline opens the notice and sends nothing', async () => {
    setOnline(false)
    render(<RemovePaymentMethodModal onClose={() => {}} />)

    await userEvent.click(screen.getByRole('button', { name: 'Quitar tarjeta' }))

    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('redeeming a license offline opens the notice and sends nothing', async () => {
    setOnline(false)
    render(<ActivateLicenseModal onClose={() => {}} onSuccess={() => {}} />)
    await userEvent.type(screen.getByPlaceholderText(/A1B2C3/), 'ABCDEFGH12345678')

    await userEvent.click(screen.getByRole('button', { name: 'Activar plan' }))

    expect(await screen.findByRole('dialog', { name: NEEDS_CONNECTION_TITLE })).toBeInTheDocument()
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })
})
