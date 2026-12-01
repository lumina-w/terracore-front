import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// AppLayout is the real one, with its sidebar, banners and the billing status
// request. What surrounds it and has nothing to do with the trial (sync loop,
// facility picker, notifications, the guided tour) is replaced by stand-ins.
vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: 'tok',
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))
vi.mock('@/context/SyncContext', () => ({
  useSyncContext: () => ({ isSyncing: false, pendingCount: 0, isOnline: true, lastSync: null }),
}))
vi.mock('@/components/layout/HeaderFacilityPicker', () => ({
  HeaderFacilityPicker: () => null,
  HeaderCompanyName: () => null,
}))
vi.mock('@/components/NotificacionesCampana', () => ({ NotificacionesCampana: () => null }))
vi.mock('@/components/shared/SyncRejections', () => ({ SyncRejectionsButton: () => null }))
vi.mock('@/hooks/useTour', () => ({ useTour: () => ({ resetAndStart: vi.fn() }) }))

import { AppLayout } from '@/components/layout/AppLayout'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

// The backend's answer for a signup that has not added a card, 2 days in.
// `trial_ends_at` is mid-afternoon UTC so its calendar day is the same in any
// time zone the suite may run in.
const TRIAL_NO_CARD = {
  plan: 'semilla',
  operation_type: 'mixta',
  billing_status: 'trial',
  is_trial: true,
  trial_ends_at: '2026-10-14T15:00:00Z',
  trial_expired: false,
  days_remaining: 12,
  active: true,
  has_payment_method: false,
  last_four: null,
  card_brand: null,
  recent_payments: [],
  next_billing_date: null,
  cancellation_requested_at: null,
  cancellation_effective_at: null,
}

// Day 14 with no card: reads still answer 200, writes 403 (back #226).
const EXPIRED_NO_CARD = {
  ...TRIAL_NO_CARD,
  trial_expired: true,
  days_remaining: null,
}

function signInAs(role: 'admin' | 'operator' | 'readonly') {
  const payload = btoa(JSON.stringify({ role, user_id: 'u-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')
}

function renderLayout(role: 'admin' | 'operator' | 'readonly', status: object, path = '/panel') {
  signInAs(role)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/billing/status/')) return json(status)
      return json({})
    }),
  )
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppLayout>
        <div>contenido de la página</div>
      </AppLayout>
    </MemoryRouter>,
  )
}

/** Lets the billing status request answer and the layout re-render with it. */
async function statusLoaded() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  expect(fetch).toHaveBeenCalledWith('/api/v1/billing/status/', expect.anything())
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AppLayout with a trial that is running and has no card', () => {
  it('tells the admin when the trial ends and that the card is to continue', async () => {
    renderLayout('admin', TRIAL_NO_CARD)

    expect(
      await screen.findByText(
        'Tu prueba gratuita termina el 14 de octubre de 2026 (quedan 12 días). Agrega tu tarjeta para seguir usando TerraCore cuando termine.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /agregar tarjeta/i })).toHaveAttribute(
      'href',
      '/suscripcion',
    )
    // The trial already runs: nothing is waiting for the card to start.
    expect(screen.queryByText(/iniciar tu prueba/i)).toBeNull()
    expect(screen.queryByRole('heading', { name: /Tu prueba gratuita terminó/ })).toBeNull()
  })

  it('leaves the ask to the last-days banner once the trial is 7 days from its end', async () => {
    renderLayout('admin', { ...TRIAL_NO_CARD, days_remaining: 5 })

    // The banner for the last week asks for the card; the notice for the stretch
    // before it steps aside so the card is not asked twice.
    expect(
      await screen.findByText(/Agrega tu tarjeta para seguir usando TerraCore sin interrupciones/),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /agregar tarjeta/i })).toHaveLength(1)
    expect(screen.queryByText(/Tu prueba gratuita termina el/)).toBeNull()
  })

  it('does not ask an account that already has a card', async () => {
    renderLayout('admin', { ...TRIAL_NO_CARD, has_payment_method: true, last_four: '4242' })
    await statusLoaded()

    expect(screen.queryByText(/agrega tu tarjeta/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /agregar tarjeta/i })).toBeNull()
  })

  it('tells an account with a card in its last week that the plan is charged to it', async () => {
    renderLayout('admin', {
      ...TRIAL_NO_CARD,
      days_remaining: 5,
      has_payment_method: true,
      last_four: '4242',
    })

    expect(
      await screen.findByText(
        'Tu prueba gratuita vence en 5 días. Cuando termine, tu plan se cobra a la tarjeta que registraste.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /agregar tarjeta/i })).toBeNull()
  })

  it('does not ask a non-admin, who cannot add the card', async () => {
    renderLayout('operator', TRIAL_NO_CARD)
    await statusLoaded()

    expect(screen.queryByText(/agrega tu tarjeta/i)).toBeNull()
  })

  it('does not say the card starts the trial when the backend sends no end date', async () => {
    renderLayout('admin', {
      ...TRIAL_NO_CARD,
      is_trial: false,
      trial_ends_at: null,
      days_remaining: null,
    })

    expect(
      await screen.findByText(
        'Agrega tu tarjeta para seguir usando TerraCore cuando termine tu prueba gratuita.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/iniciar tu prueba/i)).toBeNull()
  })

  it('shows a single banner before the last week, not the countdown next to the card notice', async () => {
    renderLayout('admin', TRIAL_NO_CARD)
    await screen.findByRole('link', { name: /agregar tarjeta/i })

    expect(screen.queryByText(/Estás en tu prueba gratuita/)).toBeNull()
    expect(screen.queryByRole('link', { name: /mejorar plan/i })).toBeNull()
  })

  it('shows a single banner in the last week, the one that asks for the card', async () => {
    renderLayout('admin', { ...TRIAL_NO_CARD, days_remaining: 5 })
    await screen.findByText(/Agrega tu tarjeta para seguir usando TerraCore sin interrupciones/)

    expect(screen.queryByText(/no pierdas el acceso/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /mejorar plan/i })).toBeNull()
  })
})

describe('AppLayout with a trial that ended without a card', () => {
  it('lets the admin keep reading and offers the card, instead of the full-screen block', async () => {
    renderLayout('admin', EXPIRED_NO_CARD)

    const addCard = await screen.findByRole('link', { name: /agregar tarjeta/i })
    expect(addCard).toHaveAttribute('href', '/suscripcion')
    expect(screen.getByText(/solo lectura/i)).toBeInTheDocument()
    // The data the backend still serves is on screen, not behind the overlay.
    expect(screen.getByText('contenido de la página')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Tu prueba gratuita terminó/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ingresar código de licencia' })).toBeNull()
    // Buying a plan is still one click away.
    expect(screen.getByRole('link', { name: /ver planes/i })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/#precios',
    )
  })

  it('points an account that already added its card to the subscription screen', async () => {
    renderLayout('admin', { ...EXPIRED_NO_CARD, has_payment_method: true, last_four: '4242' })

    const link = await screen.findByRole('link', { name: /ver suscripción/i })
    expect(link).toHaveAttribute('href', '/suscripcion')
    expect(screen.queryByRole('link', { name: /agregar tarjeta/i })).toBeNull()
  })

  it('shows a non-admin the page without the admin banner or the block', async () => {
    renderLayout('operator', EXPIRED_NO_CARD)
    await statusLoaded()

    expect(screen.getByText('contenido de la página')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Tu prueba gratuita terminó/ })).toBeNull()
    expect(screen.queryByRole('link', { name: /agregar tarjeta/i })).toBeNull()
  })

  it('keeps the full-screen block for an account that is not active, where nothing can be read', async () => {
    renderLayout('admin', { ...EXPIRED_NO_CARD, active: false })

    expect(
      await screen.findByRole('heading', { name: /Tu prueba gratuita terminó/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ingresar código de licencia' })).toBeInTheDocument()
    // It cannot add a card either: only a license reactivates it.
    expect(screen.queryByRole('link', { name: /agregar tarjeta/i })).toBeNull()
  })
})

describe('AppLayout on the subscription screen of a blocked account', () => {
  it('does not cover /suscripcion with the expired-trial block', async () => {
    renderLayout('admin', { ...EXPIRED_NO_CARD, active: false }, '/suscripcion')
    await statusLoaded()

    expect(screen.queryByRole('heading', { name: /Tu prueba gratuita terminó/ })).toBeNull()
    expect(screen.getByText('contenido de la página')).toBeInTheDocument()
  })

  it('does not cover /suscripcion with the paused-subscription block, but does elsewhere', async () => {
    const cancelled = {
      ...TRIAL_NO_CARD,
      billing_status: 'cancelled',
      is_trial: false,
      active: false,
    }
    const { unmount } = renderLayout('admin', cancelled, '/suscripcion')
    await statusLoaded()
    expect(screen.queryByText('Tu suscripción está pausada')).toBeNull()
    unmount()

    renderLayout('admin', cancelled, '/panel')
    expect(await screen.findByText('Tu suscripción está pausada')).toBeInTheDocument()
  })
})
