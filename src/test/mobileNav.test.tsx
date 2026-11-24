import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const outboxCount = vi.hoisted(() => vi.fn())
vi.mock('@/lib/db', () => ({ db: { outbox: { count: outboxCount } } }))
// `pendingCount` is outbox entries plus deferred actions; the test drives the first.
vi.mock('@/lib/localData', () => ({
  clearLocalData: vi.fn(),
  pendingCount: () => outboxCount(),
}))

import { AuthProvider } from '@/context/auth-context'
import { MobileNav } from '@/components/layout/MobileNav'
import { clearLocalData } from '@/lib/localData'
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

function signInAs(role: string) {
  const payload = btoa(JSON.stringify({ role, user_id: 'u-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')
}

let hrefSetter: ReturnType<typeof vi.fn<(value: string) => void>>
let logoutRequests: Array<{ refresh: string }>

function renderNav(access: ModuleAccess = ALL_ACCESS) {
  return render(
    <AuthProvider>
      <MobileNav moduleAccess={access} activeNav="dashboard" />
    </AuthProvider>,
  )
}

const hasLink = (href: string) => document.querySelector(`a[href="${href}"]`) !== null

beforeEach(() => {
  signInAs('admin')
  logoutRequests = []
  outboxCount.mockReset().mockResolvedValue(0)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/auth/logout/')) {
        logoutRequests.push(JSON.parse(String(init?.body)))
        return new Response('{}', { status: 200 })
      }
      return new Response(
        JSON.stringify({ full_name: 'Ana Pérez', role: 'admin', farm_name: 'La Aurora' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }),
  )
  vi.mocked(clearLocalData).mockReset().mockResolvedValue(undefined)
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

describe('MobileNav, the menu below the desktop breakpoint', () => {
  it('offers every module the sidebar has to an admin: tabs plus the Más sheet', () => {
    renderNav()
    for (const href of [
      '/panel',
      '/animales',
      '/cultivos',
      '/insumos',
      '/herramientas',
      '/produccion',
      '/salud-animal',
      '/usuarios',
      '/sedes',
      '/finanzas',
      '/suscripcion',
    ]) {
      expect(hasLink(href), href).toBe(true)
    }
  })

  it('hides the admin modules from a non-admin', () => {
    signInAs('operator')
    renderNav()
    for (const href of ['/usuarios', '/sedes', '/finanzas', '/suscripcion']) {
      expect(hasLink(href), href).toBe(false)
    }
    expect(hasLink('/insumos')).toBe(true)
  })

  it('keeps Herramientas with a lock when the plan does not include it, hides it while the plan is unknown', () => {
    const { unmount } = renderNav({ ...ALL_ACCESS, tools: false })
    // Locked: the page says it is Profesional's and how to get it.
    expect(hasLink('/herramientas')).toBe(true)
    unmount()
    const unknown = renderNav({ ...ALL_ACCESS, tools: false, planKnown: false })
    expect(hasLink('/herramientas')).toBe(false)
    unknown.unmount()
    renderNav({ ...ALL_ACCESS, tools: true })
    expect(hasLink('/herramientas')).toBe(true)
  })

  it('follows the operation type: an agricola tenant loses Animales and Salud Animal', () => {
    renderNav({ ...ALL_ACCESS, animals: false, healthAnimals: false })
    expect(hasLink('/animales')).toBe(false)
    expect(hasLink('/salud-animal')).toBe(false)
    expect(hasLink('/cultivos')).toBe(true)
  })

  it('shows the profile loaded from the server inside the sheet', async () => {
    renderNav()
    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByText(/La Aurora/)).toBeInTheDocument()
  })

  it('keeps the sheet closed to assistive tech until Más is pressed', async () => {
    const user = userEvent.setup()
    renderNav()
    expect(screen.queryByRole('dialog', { name: 'Más módulos' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Más' }))
    expect(screen.getByRole('dialog', { name: 'Más módulos' })).toBeInTheDocument()
  })
})

describe('MobileNav sign out', () => {
  async function openSheet() {
    const user = userEvent.setup()
    renderNav()
    await user.click(screen.getByRole('button', { name: 'Más' }))
    return user
  }

  it('signs out once: one request to the server, one wipe of the offline data', async () => {
    const user = await openSheet()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
    expect(logoutRequests).toEqual([{ refresh: 'refresh-1' }])
    expect(clearLocalData).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('tc_access')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBeNull()
  })

  it('asks first when changes are still waiting to sync', async () => {
    outboxCount.mockResolvedValue(3)
    const user = await openSheet()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(await screen.findByRole('alertdialog')).toHaveTextContent('sin sincronizar')
    expect(hrefSetter).not.toHaveBeenCalled()
    expect(localStorage.getItem('tc_refresh')).toBe('refresh-1')

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(localStorage.getItem('tc_refresh')).toBe('refresh-1')
  })

  it('asks first without a connection, because the user could not sign back in', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const user = await openSheet()
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(await screen.findByRole('alertdialog')).toHaveTextContent('sin conexión')
    const confirm = screen.getAllByRole('button', { name: 'Cerrar sesión' }).at(-1)!
    await user.click(confirm)
    await waitFor(() => expect(hrefSetter).toHaveBeenCalledWith('/ingresar'))
  })
})
