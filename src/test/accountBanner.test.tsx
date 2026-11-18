import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { accountBanner, type AccountBannerStatus } from '@/lib/accountBanner'
import { AccountBanner } from '@/components/billing/AccountBanner'

// A running trial with a card, 12 days left. `trial_ends_at` is mid-afternoon
// UTC so its calendar day is the same in any time zone the suite may run in.
const TRIAL: AccountBannerStatus = {
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: '2026-10-14T15:00:00Z',
  trial_expired: false,
  days_remaining: 12,
  active: true,
  has_payment_method: true,
}
const NO_CARD = { ...TRIAL, has_payment_method: false }

const kind = (status: Partial<AccountBannerStatus>) => accountBanner({ ...TRIAL, ...status })?.kind

describe('accountBanner picks one strip per state', () => {
  it('says nothing without a status or for a paid account', () => {
    expect(accountBanner(null)).toBeNull()
    expect(
      kind({ billing_status: 'active', is_trial: false, days_remaining: null }),
    ).toBeUndefined()
  })

  it('puts a failed charge first', () => {
    const spec = accountBanner({ ...TRIAL, billing_status: 'past_due', is_trial: false })
    expect(spec?.kind).toBe('past_due')
    expect(spec?.actions[0]).toMatchObject({ label: 'Actualizar tarjeta', to: '/suscripcion' })
  })

  it('asks for the card while the trial runs without one', () => {
    expect(accountBanner(NO_CARD)?.message).toBe(
      'Tu prueba gratuita termina el 14 de octubre de 2026 (quedan 12 días). Agrega tu tarjeta para seguir usando TerraCore cuando termine.',
    )
    expect(accountBanner({ ...NO_CARD, days_remaining: 1 })?.message).toContain('vence en 1 día.')
  })

  it('escalates the ask in the last week and never lets it be closed', () => {
    expect(accountBanner({ ...NO_CARD, days_remaining: 5 })).toMatchObject({
      kind: 'trial_last_days_no_card',
      tone: 'warning',
      dismissible: false,
    })
    expect(accountBanner({ ...NO_CARD, days_remaining: 3 })?.tone).toBe('danger')
    expect(accountBanner({ ...NO_CARD, days_remaining: 0 })?.message).toMatch(
      /^Tu prueba gratuita vence hoy\./,
    )
  })

  it('tells an account with a card that the plan is charged to it', () => {
    expect(accountBanner({ ...TRIAL, days_remaining: 0 })?.message).toBe(
      'Tu prueba gratuita vence hoy. Cuando termine, tu plan se cobra a la tarjeta que registraste.',
    )
  })

  it('only lets the calm countdown be closed', () => {
    expect(accountBanner(TRIAL)).toMatchObject({ kind: 'trial', dismissible: true })
    expect(accountBanner({ ...TRIAL, days_remaining: 1 })?.message).toBeDefined()
    expect(accountBanner({ ...TRIAL, days_remaining: null })?.message).toBe(
      'Estás en tu prueba gratuita, con acceso completo a los módulos de tu plan.',
    )
  })

  it('leaves an inactive account with a running trial to BlockedScreen', () => {
    // It used to get "se cobra a la tarjeta que registraste" with no card.
    expect(accountBanner({ ...NO_CARD, active: false, days_remaining: 5 })).toBeNull()
  })

  it('offers the card or the subscription once a trial ends in read-only', () => {
    const ended = { ...NO_CARD, trial_expired: true, days_remaining: null }
    expect(accountBanner(ended)?.actions.map((a) => a.label)).toEqual([
      'Agregar tarjeta',
      'Ver planes',
    ])
    expect(
      accountBanner({ ...ended, has_payment_method: true })?.actions.map((a) => a.label),
    ).toEqual(['Ver suscripción', 'Ver planes'])
    expect(accountBanner({ ...ended, active: false })?.kind).toBe('trial_ended')
  })
})

describe('AccountBanner', () => {
  it('hides the countdown once closed', async () => {
    render(
      <MemoryRouter>
        <AccountBanner status={TRIAL} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /mejorar plan/i })).toHaveAttribute(
      'href',
      '/suscripcion',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
