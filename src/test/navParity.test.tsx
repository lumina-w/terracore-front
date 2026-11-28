import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/lib/localData', () => ({ clearLocalData: vi.fn() }))
vi.mock('@/lib/db', () => ({ db: { outbox: { count: vi.fn().mockResolvedValue(0) } } }))

import { AuthProvider } from '@/context/auth-context'
import { SidebarNav } from '@/components/layout/SidebarNav'
import { MobileNav } from '@/components/layout/MobileNav'
import { computeModuleAccess, type ModuleAccess } from '@/hooks/useModuleAccess'

/**
 * Each screen size has its own menu (the sidebar from `lg` up, the bottom menu
 * below it), and they must offer the same things: only the layout changes.
 */

function signInAs(role: string) {
  const payload = btoa(JSON.stringify({ role, user_id: 'u-1' }))
  localStorage.setItem('tc_access', `header.${payload}.signature`)
  localStorage.setItem('tc_refresh', 'refresh-1')
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ full_name: 'Ana Pérez', role: 'admin' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

type Status = Parameters<typeof computeModuleAccess>[0]

const SCENARIOS: Array<{ name: string; role: string; status: Status }> = [
  {
    name: 'admin, semilla, mixta',
    role: 'admin',
    status: { plan: 'semilla', operation_type: 'mixta', tools_enabled: false },
  },
  {
    name: 'admin, profesional, mixta',
    role: 'admin',
    status: { plan: 'profesional', operation_type: 'mixta', tools_enabled: true },
  },
  {
    name: 'admin, enterprise, ganadera',
    role: 'admin',
    status: { plan: 'enterprise', operation_type: 'ganadera', tools_enabled: true },
  },
  {
    name: 'admin, profesional, agricola',
    role: 'admin',
    status: { plan: 'profesional', operation_type: 'agricola', tools_enabled: true },
  },
  {
    name: 'operator, semilla, agricola',
    role: 'operator',
    status: { plan: 'semilla', operation_type: 'agricola', tools_enabled: false },
  },
  {
    name: 'operator, enterprise, ganadera',
    role: 'operator',
    status: { plan: 'enterprise', operation_type: 'ganadera', tools_enabled: true },
  },
  {
    name: 'readonly, profesional, mixta',
    role: 'readonly',
    status: { plan: 'profesional', operation_type: 'mixta', tools_enabled: true },
  },
  { name: 'plan not known yet', role: 'admin', status: null },
]

/** Every module link a menu renders, as `href|label`, sorted. */
function links(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll('a[href]'))
    .map((a) => `${a.getAttribute('href')}|${a.textContent?.trim()}`)
    .sort()
}

/** The tabs of the bottom bar rename two labels to fit; compare by href. */
const hrefs = (all: string[]) => all.map((l) => l.split('|')[0])

function renderMenu(menu: 'sidebar' | 'bottom', access: ModuleAccess) {
  const tree =
    menu === 'sidebar' ? (
      <SidebarNav moduleAccess={access} activeNav="dashboard" />
    ) : (
      <MobileNav moduleAccess={access} activeNav="dashboard" />
    )
  return render(<AuthProvider>{tree}</AuthProvider>)
}

describe('sidebar and bottom menu parity', () => {
  it('organizes every enabled module by product area', () => {
    signInAs('admin')
    const access = computeModuleAccess({
      plan: 'profesional',
      operation_type: 'mixta',
      tools_enabled: true,
    })
    const side = renderMenu('sidebar', access)
    const groups = Array.from(side.container.querySelectorAll('aside nav > div')).map((group) => ({
      label: group.querySelector('p')?.textContent,
      items: Array.from(group.querySelectorAll('a')).map((link) => link.textContent?.trim()),
    }))

    expect(groups).toEqual([
      { label: 'General', items: ['Panel Central'] },
      { label: 'Operación', items: ['Animales', 'Cultivos', 'Producción', 'Salud Animal'] },
      { label: 'Recursos', items: ['Insumos', 'Herramientas'] },
      { label: 'Gestión', items: ['Finanzas', 'Sedes', 'Usuarios', 'Suscripción'] },
    ])
  })

  it.each(SCENARIOS)('offer the same modules: $name', ({ role, status }) => {
    signInAs(role)
    const access = computeModuleAccess(status)

    const side = renderMenu('sidebar', access)
    const sidebarLinks = hrefs(links(side.container))
    side.unmount()

    const bottom = renderMenu('bottom', access)
    const bottomLinks = hrefs(links(bottom.container))

    expect(bottomLinks).toEqual(sidebarLinks)
    expect(sidebarLinks.length).toBeGreaterThan(0)
  })

  it.each(SCENARIOS)('both gate by role: $name', ({ role, status }) => {
    signInAs(role)
    const access = computeModuleAccess(status)
    for (const menu of ['sidebar', 'bottom'] as const) {
      const { container, unmount } = renderMenu(menu, access)
      const found = hrefs(links(container))
      for (const adminOnly of ['/usuarios', '/sedes', '/finanzas', '/suscripcion']) {
        expect(found.includes(adminOnly), `${menu} ${adminOnly}`).toBe(role === 'admin')
      }
      // Without the plan, Herramientas stays in both menus with a lock; while the plan is
      // unknown it stays out, so a guess never shows it.
      expect(found.includes('/herramientas'), `${menu} /herramientas`).toBe(
        access.tools || access.planKnown !== false,
      )
      expect(found.includes('/animales'), `${menu} /animales`).toBe(access.animals)
      expect(found.includes('/salud-animal'), `${menu} /salud-animal`).toBe(access.healthAnimals)
      expect(found.includes('/cultivos'), `${menu} /cultivos`).toBe(access.crops)
      unmount()
    }
  })

  it('both offer the profile and Cerrar sesión', async () => {
    signInAs('admin')
    const access = computeModuleAccess({ plan: 'profesional', operation_type: 'mixta' })

    const side = renderMenu('sidebar', access)
    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(side.container.querySelector('[data-tour="perfil"]')).not.toBeNull()
    side.unmount()

    const bottom = renderMenu('bottom', access)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Más' }))
    expect(await screen.findByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(bottom.container.querySelector('[data-tour="perfil"]')).not.toBeNull()
  })

  it('each one is hidden at the other size: sidebar below lg, bottom menu from lg', () => {
    signInAs('admin')
    const access = computeModuleAccess({ plan: 'profesional', operation_type: 'mixta' })

    const side = renderMenu('sidebar', access)
    const aside = side.container.querySelector('aside')!
    expect(aside.className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(aside.className).toContain('lg:flex')
    side.unmount()

    const bottom = renderMenu('bottom', access)
    expect(bottom.container.querySelector('nav')!.className).toContain('lg:hidden')
    expect(bottom.container.querySelector('[data-nav-sheet]')!.parentElement!.className).toContain(
      'lg:hidden',
    )
  })
})
