import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'

// The real router, auth provider, guards and fetchWithAuth run here; the heavy
// parts around them (offline database, sync loop, facility picker and the pages
// themselves) are stand-ins, the same way appSession.test.tsx does it.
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
vi.mock('@/features/cultivos/cultivos-page', () => ({
  CultivosPage: () => <div>página de cultivos</div>,
}))
vi.mock('@/features/salud-animal/salud-animal-page', () => ({
  SaludAnimalPage: () => <div>página de salud animal</div>,
}))
vi.mock('@/features/herramientas/herramientas-page', () => ({
  HerramientasPage: () => <div>página de herramientas</div>,
}))
vi.mock('@/features/finance/FinancePage', () => ({
  FinancePage: () => <div>página de finanzas</div>,
}))
vi.mock('@/features/facilities/facilities-page', () => ({
  FacilitiesPage: () => <div>página de sedes</div>,
}))
vi.mock('@/features/billing/billing-page', () => ({
  BillingPage: () => <div>página de suscripción</div>,
}))

import App from '@/App'
import { clearTenantInactive } from '@/lib/tenantInactive'
import { PLAN_BLOCKED_MSG } from '@/components/layout/PlanRoute'
import { OPERATION_BLOCKED_MSG } from '@/lib/operation'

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

function signInAs(role: 'admin' | 'operator' | 'readonly') {
  const payload = btoa(JSON.stringify({ role, user_id: 'u-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')
}

/**
 * `/auth/users/me/` is what ends the session check (`authReady`) and reports a
 * forced password change. `me` lets a test hold that answer back.
 */
function mockApi({
  status = STATUS,
  me = () => Promise.resolve(json(200, { must_change_password: false })),
}: {
  status?: Partial<typeof STATUS>
  me?: () => Promise<Response>
} = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/auth/users/me/')) return me()
      if (url.includes('/billing/status/'))
        return Promise.resolve(json(200, { ...STATUS, ...status }))
      return Promise.resolve(json(200, {}))
    }),
  )
}

/** Lets every already-settled promise (the mocked requests) run its callbacks. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function visit(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  clearTenantInactive()
})

afterEach(() => {
  clearTenantInactive()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

const PLAN_AND_OPERATION_ROUTES = [
  ['/animales', 'página de animales', 'OperationRoute'],
  ['/cultivos', 'página de cultivos', 'OperationRoute'],
  ['/salud-animal', 'página de salud animal', 'OperationRoute'],
  ['/herramientas', 'página de herramientas', 'PlanRoute'],
  ['/finanzas', 'página de finanzas', 'PlanRoute'],
] as const

describe('PlanRoute and OperationRoute with a temporary password', () => {
  it.each(PLAN_AND_OPERATION_ROUTES)(
    'sends %s to /cambiar-clave instead of opening the page (%s, %s)',
    async (path, page) => {
      signInAs('operator')
      mockApi({ me: () => Promise.resolve(json(200, { must_change_password: true })) })

      visit(path)

      expect(await screen.findByText('cambia tu clave')).toBeInTheDocument()
      expect(screen.queryByText(page)).toBeNull()
      expect(window.location.pathname).toBe('/cambiar-clave')
    },
  )
})

describe('PlanRoute and OperationRoute before the session is confirmed', () => {
  /** A `/auth/users/me/` that stays unanswered until the test lets it go. */
  function heldSession() {
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    return {
      release: () => release(),
      me: () => gate.then(() => json(200, { must_change_password: false })),
    }
  }

  it('does not open an allowed page until authReady, then opens it', async () => {
    signInAs('admin')
    const session = heldSession()
    mockApi({ me: session.me })

    visit('/finanzas')

    // Nothing is decided yet: no page, no redirect.
    await settle()
    expect(screen.queryByText('página de finanzas')).toBeNull()
    expect(window.location.pathname).toBe('/finanzas')

    session.release()

    expect(await screen.findByText('página de finanzas')).toBeInTheDocument()
  })

  it('does not send a Semilla tenant away from /herramientas before authReady', async () => {
    signInAs('admin')
    const session = heldSession()
    mockApi({ status: { plan: 'semilla' }, me: session.me })

    visit('/herramientas')

    await settle()
    expect(screen.queryByText('página de herramientas')).toBeNull()
    expect(screen.queryByText('panel central')).toBeNull()
    expect(window.location.pathname).toBe('/herramientas')

    session.release()

    // Once the session is known the plan decides, with its reason.
    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent(PLAN_BLOCKED_MSG)
    expect(window.location.pathname).toBe('/panel')
  })

  it('does not send an agrícola tenant away from /animales before authReady', async () => {
    signInAs('admin')
    const session = heldSession()
    mockApi({ status: { operation_type: 'agricola' }, me: session.me })

    visit('/animales')

    await settle()
    expect(screen.queryByText('página de animales')).toBeNull()
    expect(screen.queryByText('panel central')).toBeNull()
    expect(window.location.pathname).toBe('/animales')

    session.release()

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent(OPERATION_BLOCKED_MSG)
    expect(window.location.pathname).toBe('/panel')
  })

  it('still sends someone with no session to log in', async () => {
    mockApi()

    visit('/herramientas')

    await waitFor(() => expect(window.location.pathname).toBe('/ingresar'))
  })
})

describe('routes the sidebar hides from a non-admin but the backend lets them read', () => {
  // Pins a decision, not a fix: /sedes, /suscripcion and /finanzas have no
  // AdminRoute because FacilityViewSet is `IsAdminRole | IsSafeMethodOnly`,
  // billing/status/ and the payment list are `IsAuthenticated` and the finance
  // reads are open to every role. Their pages hide the write actions themselves.
  it.each([
    ['/sedes', 'página de sedes'],
    ['/suscripcion', 'página de suscripción'],
    ['/finanzas', 'página de finanzas'],
  ])('lets an operator who types %s read it', async (path, page) => {
    signInAs('operator')
    mockApi()

    visit(path)

    expect(await screen.findByText(page)).toBeInTheDocument()
    expect(window.location.pathname).toBe(path)
  })
})
