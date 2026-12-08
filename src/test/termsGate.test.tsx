import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// The real router, auth provider, guards, acceptance screen, fetchWithAuth and
// queue of deferred actions run here, over an in-memory Dexie. The heavy parts
// around them (sync loop, facility picker, the pages themselves) are stand-ins,
// the same way routeGuardsSession.test.tsx does it.
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/hooks/useDBInit', () => ({ useDBInit: () => ({ status: 'ready', error: null }) }))
vi.mock('@/context/SyncContext', () => ({
  SyncProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useSyncContext: () => ({
    isSyncing: false,
    pendingCount: 0,
    isOnline: true,
    lastSync: null,
    lastError: null,
    readOnly: false,
    sync: () => {},
  }),
}))
vi.mock('@/context/facility-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/context/facility-context')>()),
  FacilityProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/features/dashboard/dashboard-page', () => ({
  DashboardPage: () => <div>panel central</div>,
}))
vi.mock('@/features/auth/ChangePasswordPage', () => ({
  ChangePasswordPage: () => <div>cambia tu clave</div>,
}))
vi.mock('@/features/animales/animales-page', () => ({
  AnimalesPage: () => <div>página de animales</div>,
}))
vi.mock('@/features/finance/FinancePage', () => ({
  FinancePage: () => <div>página de finanzas</div>,
}))

import App from '@/App'
import { db } from '@/lib/db'
import { clearTenantInactive } from '@/lib/tenantInactive'
import { ACCEPT_TERMS_DEDUPE, ACCEPT_TERMS_PATH } from '@/lib/terms'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb
const ME = '/api/v1/auth/users/me/'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const STATUS = {
  plan: 'profesional',
  operation_type: 'mixta',
  billing_status: 'active',
  is_trial: false,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: null,
  active: true,
  has_payment_method: true,
  next_billing_date: null,
}

type Call = { url: string; init: RequestInit }
let calls: Call[]

/**
 * A backend where `/auth/users/me/` answers `me` (a function, so a test can
 * change what the account looks like) and the acceptance is recorded, unless
 * `offline`: then nothing reaches the server.
 */
function mockApi({
  me = () => ({ must_change_password: false, terms_acceptance_required: true }),
  offline = () => false,
}: {
  me?: () => Record<string, unknown>
  offline?: () => boolean
} = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input)
      calls.push({ url, init })
      if (offline()) throw new TypeError('Failed to fetch')
      if (url.endsWith(ACCEPT_TERMS_PATH)) {
        return json(200, { detail: 'Registramos tu aceptación.', terms_acceptance_required: false })
      }
      if (url.includes('/auth/users/me/')) return json(200, me())
      if (url.includes('/billing/status/')) return json(200, STATUS)
      return json(200, {})
    }),
  )
}

const acceptCalls = () => calls.filter((c) => c.url.endsWith(ACCEPT_TERMS_PATH))

function signIn() {
  const payload = btoa(JSON.stringify({ role: 'admin', user_id: 'u-1', tenant_id: 't-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')
}

function visit(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

async function saveMe(me: Record<string, unknown>) {
  await fake.api_cache.put({ key: ME, body: JSON.stringify(me), cached_at: 'then' })
}

const checkbox = () => screen.findByRole('checkbox')
const continuar = () => screen.getByRole('button', { name: 'Continuar' })

beforeEach(() => {
  calls = []
  resetFakeDb(fake)
  localStorage.clear()
  sessionStorage.clear()
  clearTenantInactive()
  signIn()
})

afterEach(() => {
  clearTenantInactive()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.pushState({}, '', '/')
})

describe('an account with no acceptance stored', () => {
  it('is sent to accept before anything else, with the checkbox of the signup', async () => {
    mockApi()

    visit('/panel')

    const box = await checkbox()
    expect(box).not.toBeChecked()
    expect(window.location.pathname).toBe('/aceptar-terminos')
    expect(screen.queryByText('panel central')).toBeNull()
    // The auth layout footer has its own Términos link: check the ones in the checkbox label.
    const label = within(box.closest('label') as HTMLElement)
    expect(label.getByRole('link', { name: 'Términos' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/terminos/',
    )
    expect(label.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute(
      'href',
      'https://terracoreapp.co/privacidad/',
    )
    expect(continuar()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeEnabled()
  })

  it.each(['/animales', '/finanzas'])(
    'cannot skip it by typing %s (the plan and operation guards go through the same gate)',
    async (path) => {
      mockApi()

      visit(path)

      await checkbox()
      expect(window.location.pathname).toBe('/aceptar-terminos')
    },
  )

  it('accepts with a connection: the server records it and the app opens', async () => {
    mockApi()
    visit('/panel')

    await userEvent.click(await checkbox())
    await userEvent.click(continuar())

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/panel')
    expect(acceptCalls()).toHaveLength(1)
    expect(JSON.parse(String(acceptCalls()[0].init.body))).toEqual({ accept_terms: true })
    expect(await fake.pending_actions.count()).toBe(0)
  })

  it('accepts without a connection: it is queued and the user goes on working', async () => {
    // The device learned about the requirement online and then lost the connection.
    let offline = false
    mockApi({ offline: () => offline })
    visit('/panel')
    await userEvent.click(await checkbox())
    offline = true

    await userEvent.click(continuar())

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    const [action] = await fake.pending_actions.toArray()
    expect(action).toMatchObject({ dedupe_key: ACCEPT_TERMS_DEDUPE, state: 'pending' })
    expect(JSON.parse(String(action.body))).toEqual({ accept_terms: true })
  })

  it('is asked on a cold start with no connection, and can still accept and continue', async () => {
    await saveMe({ must_change_password: false, terms_acceptance_required: true })
    mockApi({ offline: () => true })

    visit('/panel')
    await userEvent.click(await checkbox())
    await userEvent.click(continuar())

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(await fake.pending_actions.count()).toBe(1)
  })

  it('is not asked again while its offline acceptance waits to be sent', async () => {
    // Accepted offline earlier; now online, and the server still says "required".
    await fake.pending_actions.add({
      method: 'POST',
      url: ACCEPT_TERMS_PATH,
      body: JSON.stringify({ accept_terms: true }),
      label: 'Aceptar los Términos y la Política de privacidad',
      module: 'Perfil',
      dedupe_key: ACCEPT_TERMS_DEDUPE,
      created_at: new Date().toISOString(),
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      state: 'pending',
      temp_id: null,
    })
    mockApi()

    visit('/panel')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/panel')
  })

  it('shows the error and stays when the server refuses', async () => {
    mockApi()
    visit('/panel')
    await userEvent.click(await checkbox())
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(500, {})),
    )

    await userEvent.click(continuar())

    expect(await screen.findByText('Error del servidor. Intenta más tarde.')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/aceptar-terminos')
  })

  it('can sign out instead', async () => {
    mockApi()
    visit('/panel')
    await checkbox()

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(localStorage.getItem('tc_access')).toBeNull())
    expect(calls.some((c) => c.url.endsWith('/auth/logout/'))).toBe(true)
    expect(acceptCalls()).toHaveLength(0)
  })
})

describe('the order with the forced password change', () => {
  it('asks for the password first', async () => {
    mockApi({ me: () => ({ must_change_password: true, terms_acceptance_required: true }) })

    visit('/panel')

    expect(await screen.findByText('cambia tu clave')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/cambiar-clave')
  })

  it('does not let the acceptance screen be opened before the password is changed', async () => {
    mockApi({ me: () => ({ must_change_password: true, terms_acceptance_required: true }) })

    visit('/aceptar-terminos')

    expect(await screen.findByText('cambia tu clave')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/cambiar-clave')
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('asks for the acceptance once the password is no longer temporary', async () => {
    mockApi({ me: () => ({ must_change_password: false, terms_acceptance_required: true }) })

    visit('/cambiar-clave')

    await checkbox()
    expect(window.location.pathname).toBe('/aceptar-terminos')
  })
})

describe('accounts that are not asked', () => {
  it('opens the app when the acceptance is already stored', async () => {
    mockApi({ me: () => ({ must_change_password: false, terms_acceptance_required: false }) })

    visit('/panel')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
  })

  it('opens the app against an older backend, whose `/me` has no such field', async () => {
    mockApi({ me: () => ({ must_change_password: false }) })

    visit('/panel')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/panel')
  })

  it('opens the app offline from a `/me` saved before the field existed', async () => {
    await saveMe({ must_change_password: false, full_name: 'Ana Ruiz' })
    mockApi({ offline: () => true })

    visit('/panel')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/panel')
  })

  it('sends the acceptance screen back to the app when there is nothing to accept', async () => {
    mockApi({ me: () => ({ must_change_password: false, terms_acceptance_required: false }) })

    visit('/aceptar-terminos')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/panel')
  })
})
