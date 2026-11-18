import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useEffect } from 'react'

// App.tsx wires the guards and the inactive-account screen. The heavy parts
// around them (the offline database, the sync loop, the facility picker and the
// pages themselves) are not what these tests are about, so they are replaced by
// stand-ins. The router, the auth provider, the guards and fetchWithAuth are the
// real ones.
vi.mock('@/hooks/useDBInit', () => ({ useDBInit: () => ({ status: 'ready', error: null }) }))
vi.mock('@/context/SyncContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/context/SyncContext')>()
  return {
    ...actual,
    SyncProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useSyncContext: () => ({
      isSyncing: false,
      pendingCount: 0,
      isOnline: true,
      lastSync: null,
      lastError: null,
      readOnly: false,
      sync: vi.fn(),
    }),
  }
})
vi.mock('@/context/facility-context', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/context/facility-context')>()
  return {
    ...actual,
    FacilityProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  }
})
vi.mock('@/features/usuarios/usuarios-page', () => ({
  UsuariosPage: () => <div>página de usuarios</div>,
}))
vi.mock('@/features/dashboard/dashboard-page', async () => {
  const { fetchWithAuth } = await import('@/services/auth')
  return {
    DashboardPage: () => {
      // The first thing any page does: ask the API for its data.
      useEffect(() => {
        fetchWithAuth('/api/v1/dashboard/').catch(() => {})
      }, [])
      return <div>panel central</div>
    },
  }
})

import App from '@/App'
import { clearTenantInactive } from '@/lib/tenantInactive'
import { ADMIN_ONLY_MSG } from '@/components/layout/AdminRoute'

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

/** Every URL answers 200 with the tenant's status unless a test overrides it. */
function mockApi(override: (url: string) => Response | undefined = () => undefined) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      const forced = override(url)
      if (forced) return Promise.resolve(forced)
      if (url.includes('/billing/status/')) return Promise.resolve(json(200, STATUS))
      return Promise.resolve(json(200, {}))
    }),
  )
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

describe('App /usuarios guard', () => {
  it('shows the page to an admin', async () => {
    signInAs('admin')
    mockApi()

    visit('/usuarios')

    expect(await screen.findByText('página de usuarios')).toBeInTheDocument()
  })

  it.each(['operator', 'readonly'] as const)(
    'sends a %s to the dashboard with the reason',
    async (role) => {
      signInAs(role)
      mockApi()

      visit('/usuarios')

      expect(await screen.findByText('panel central')).toBeInTheDocument()
      expect(screen.queryByText('página de usuarios')).toBeNull()
      expect(await screen.findByRole('alert')).toHaveTextContent(ADMIN_ONLY_MSG)
      expect(window.location.pathname).toBe('/panel')
    },
  )
})

describe('App inactive account screen', () => {
  it('covers the app once a request is refused with tenant_inactive', async () => {
    signInAs('operator')
    mockApi((url) =>
      url.includes('/dashboard/')
        ? json(403, { detail: 'Tu cuenta está inactiva.', code: 'tenant_inactive' })
        : undefined,
    )

    visit('/panel')

    expect(
      await screen.findByRole('alertdialog', { name: 'Tu cuenta está inactiva' }),
    ).toBeVisible()
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
  })

  it('stays out of the way when the same request is refused for another reason', async () => {
    signInAs('operator')
    mockApi((url) =>
      url.includes('/dashboard/')
        ? json(403, { detail: 'No tienes permiso.', code: 'permission_denied' })
        : undefined,
    )

    visit('/panel')

    expect(await screen.findByText('panel central')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
