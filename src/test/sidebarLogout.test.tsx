import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// The offline database is not what is tested: only how many times the sign-out
// runs and what it leaves behind.
const outboxCount = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ db: { outbox: { count: outboxCount } } }))
// `pendingCount` is outbox entries plus deferred actions; the test drives the first.
vi.mock('@/lib/localData', () => ({
  clearLocalData: vi.fn(),
  pendingCount: () => outboxCount(),
}))

// Real services/auth, with `logoutUser` wrapped so the test can count its calls.
vi.mock('@/services/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/auth')>()
  return { ...actual, logoutUser: vi.fn(actual.logoutUser) }
})

import { AuthProvider } from '@/context/auth-context'
import { SidebarNav } from '@/components/layout/SidebarNav'
import { clearLocalData } from '@/lib/localData'
import { logoutUser } from '@/services/auth'
import { createVault, unlockSession } from '@/lib/offlineVault'
import type { ModuleAccess } from '@/hooks/useModuleAccess'

const ALL_ACCESS: ModuleAccess = {
  animals: true,
  crops: true,
  supplies: true,
  healthAnimals: true,
  production: true,
  dashboard: true,
  tools: true,
  finance: true,
  facilities: true,
  csvImport: true,
  csvExport: true,
  suppliers: true,
}

let hrefSetter: ReturnType<typeof vi.fn<(value: string) => void>>
let logoutRequests: Array<{ refresh: string }>

beforeEach(() => {
  const payload = btoa(JSON.stringify({ role: 'operator', user_id: 'u-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')

  logoutRequests = []
  outboxCount.mockReset().mockResolvedValue(0)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/auth/logout/')) {
        logoutRequests.push(JSON.parse(String(init?.body)))
        return new Response('{}', { status: 200 })
      }
      // /auth/users/me/ and anything else the shell asks for.
      return new Response(JSON.stringify({ full_name: 'Ana Pérez', role: 'operator' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  vi.mocked(clearLocalData).mockReset().mockResolvedValue(undefined)
  vi.mocked(logoutUser).mockClear()

  hrefSetter = vi.fn<(value: string) => void>()
  const fakeLocation = {
    ...window.location,
    set href(value: string) {
      hrefSetter(value)
    },
  }
  vi.spyOn(window, 'location', 'get').mockReturnValue(fakeLocation as unknown as Location)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  sessionStorage.clear()
})

describe('SidebarNav sign out', () => {
  it('signs out once: one request to the server, one wipe of the offline data', async () => {
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SidebarNav moduleAccess={ALL_ACCESS} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
    // The refresh token is invalidated on the server exactly once...
    expect(logoutRequests).toEqual([{ refresh: 'refresh-1' }])
    // ...and the sign-out routine runs once, not once from the sidebar and once
    // more from the auth context.
    expect(logoutUser).toHaveBeenCalledTimes(1)
    expect(clearLocalData).toHaveBeenCalledTimes(1)
    // The local session is gone.
    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
  })

  it('still leaves for the login when the sign-out routine fails', async () => {
    vi.mocked(logoutUser).mockRejectedValueOnce(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SidebarNav moduleAccess={ALL_ACCESS} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
  })

  it('asks first when changes are still waiting to sync, like the bottom menu', async () => {
    outboxCount.mockResolvedValue(3)
    const user = userEvent.setup()
    render(
      <AuthProvider>
        <SidebarNav moduleAccess={ALL_ACCESS} />
      </AuthProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(await screen.findByRole('alertdialog')).toHaveTextContent('sin sincronizar')
    expect(hrefSetter).not.toHaveBeenCalled()
    expect(localStorage.getItem('tc_refresh')).toBe('refresh-1')

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    const confirm = (await screen.findAllByRole('button', { name: 'Cerrar sesión' })).at(-1)!
    await user.click(confirm)
    await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
  })

  it('keeps the sign out button when the sidebar is collapsed to icons', () => {
    render(
      <AuthProvider>
        <SidebarNav moduleAccess={ALL_ACCESS} expanded={false} />
      </AuthProvider>,
    )
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  describe('a password session', () => {
    const renderNav = () =>
      render(
        <AuthProvider>
          <SidebarNav moduleAccess={ALL_ACCESS} />
        </AuthProvider>,
      )

    it('asks, and "Cerrar sesión" keeps the data to sign back in offline', async () => {
      await createVault('ana@finca.co', 'secreto-123')
      const user = userEvent.setup()
      renderNav()

      await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
      const dialog = await screen.findByRole('alertdialog')
      expect(dialog).toHaveTextContent('podrás volver a entrar sin internet')
      const buttons = screen.getAllByRole('button', { name: 'Cerrar sesión' })
      await user.click(buttons.at(-1)!)

      await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
      expect(logoutRequests).toEqual([])
      expect(clearLocalData).not.toHaveBeenCalled()
      expect((await unlockSession('ana@finca.co', 'secreto-123')).ok).toBe(true)
    })

    it('"Cerrar y borrar este dispositivo" revokes, wipes and forgets the offline sign-in', async () => {
      await createVault('ana@finca.co', 'secreto-123')
      outboxCount.mockResolvedValue(2)
      const user = userEvent.setup()
      renderNav()

      await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
      expect(await screen.findByRole('alertdialog')).toHaveTextContent(
        'se pierden 2 cambios sin sincronizar',
      )
      await user.click(screen.getByRole('button', { name: /Cerrar y borrar este dispositivo/ }))

      await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
      expect(logoutRequests).toEqual([{ refresh: 'refresh-1' }])
      expect(clearLocalData).toHaveBeenCalledTimes(1)
      expect(await unlockSession('ana@finca.co', 'secreto-123')).toEqual({
        ok: false,
        reason: 'none',
      })
    })
  })
})
