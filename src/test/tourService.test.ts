import { describe, it, expect, afterEach } from 'vitest'
import { TERRACORE_ICON, tourService } from '@/services/tourService'

const ALL_HREFS = [
  '/panel',
  '/animales',
  '/cultivos',
  '/produccion',
  '/salud-animal',
  '/insumos',
  '/herramientas',
  '/finanzas',
  '/sedes',
  '/usuarios',
  '/suscripcion',
]

/**
 * Minimal stand-in for the bottom menu: the bar with the first links as tabs,
 * the "Más" button, and the sheet (always mounted) with the rest, the profile
 * and the sign out button, plus the header's offline indicator.
 */
function renderShell(hrefs: string[], tabCount = 3) {
  const tabs = hrefs.slice(0, tabCount)
  const sheet = hrefs.slice(tabCount)
  document.body.innerHTML = `
    <header><div data-tour="sync"></div></header>
    <nav data-tour="nav">
      ${tabs.map((h) => `<a href="${h}">${h}</a>`).join('')}
      <button data-tour="more">Más</button>
    </nav>
    <div data-nav-sheet role="dialog">
      <button data-tour="perfil">Perfil</button>
      ${sheet.map((h) => `<a href="${h}">${h}</a>`).join('')}
      <button data-tour="logout">Cerrar sesión</button>
    </div>`
}

const titles = () => tourService.resolveSteps().map((s) => s.title)

describe('tourService.resolveSteps', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('walks the bar modules, then "Más", then the sheet modules, profile and sign out', () => {
    renderShell(ALL_HREFS)
    expect(titles()).toEqual([
      '¡Hola!',
      'Tu menú',
      'Panel Central',
      'Animales',
      'Cultivos',
      'Más módulos',
      'Producción',
      'Salud Animal',
      'Insumos',
      'Herramientas',
      'Finanzas',
      'Sedes',
      'Usuarios',
      'Suscripción',
      'Tu perfil',
      'Cerrar sesión',
      'Modo sin conexión',
      '¡Todo listo!',
    ])
  })

  it('gives every step a description', () => {
    renderShell(ALL_HREFS)
    for (const step of tourService.resolveSteps()) {
      expect(step.intro.length).toBeGreaterThan(20)
    }
  })

  it('points the bar right after the welcome, the same way at every screen size', () => {
    renderShell(ALL_HREFS)
    const [, menu, panel] = tourService.resolveSteps()
    expect(menu.title).toBe('Tu menú')
    expect(menu.element).toBe(document.querySelector('[data-tour="nav"]'))
    expect(panel.title).toBe('Panel Central')
  })

  it('finds a module wherever it lives: a tab or the sheet', () => {
    renderShell(['/panel', '/insumos', '/produccion', '/cultivos'])
    const steps = tourService.resolveSteps()
    const cultivos = steps.find((s) => s.title === 'Cultivos')
    expect(cultivos?.element?.closest('[data-nav-sheet]')).not.toBeNull()
    const insumos = steps.find((s) => s.title === 'Insumos')
    expect(insumos?.element?.closest('nav')).not.toBeNull()
  })

  it('points the sign out button of the sheet', () => {
    renderShell(['/panel'])
    const logout = tourService.resolveSteps().find((s) => s.title === 'Cerrar sesión')
    expect(logout?.element).toBe(document.querySelector('[data-tour="logout"]'))
  })

  it('skips the modules the menu hides for an agrícola operator', () => {
    renderShell(['/panel', '/cultivos', '/insumos', '/produccion'])
    const shown = titles()
    expect(shown).toContain('Cultivos')
    for (const hidden of ['Animales', 'Salud Animal', 'Usuarios', 'Finanzas', 'Suscripción']) {
      expect(shown).not.toContain(hidden)
    }
  })

  it('leaves out Cultivos for a ganadera tenant even while the menu still shows it', () => {
    renderShell(ALL_HREFS)
    const steps = tourService.resolveSteps(false, 'ganadera')
    const shown = steps.map((s) => s.title)
    expect(shown).toContain('Animales')
    expect(shown).toContain('Salud Animal')
    expect(shown).not.toContain('Cultivos')
    const text = steps.map((s) => s.intro).join(' ')
    expect(text).not.toMatch(/cultivos|cosecha|fertilizantes/i)
  })

  it('leaves out Animales and Salud Animal for an agrícola tenant and drops vaccines from the text', () => {
    renderShell(ALL_HREFS)
    const steps = tourService.resolveSteps(false, 'agricola')
    const shown = steps.map((s) => s.title)
    expect(shown).toContain('Cultivos')
    expect(shown).not.toContain('Animales')
    expect(shown).not.toContain('Salud Animal')
    const text = steps.map((s) => s.intro).join(' ')
    expect(text).not.toMatch(/animales|vacunas|potrero|leche/i)
  })

  it('keeps both axes for a mixta tenant and while the operation is unknown', () => {
    renderShell(ALL_HREFS)
    for (const operation of ['mixta', null] as const) {
      const shown = tourService.resolveSteps(false, operation).map((s) => s.title)
      expect(shown).toEqual(expect.arrayContaining(['Animales', 'Cultivos', 'Salud Animal']))
    }
  })

  it('always highlights the offline indicator as a feature', () => {
    renderShell(['/panel'])
    const offline = tourService.resolveSteps().find((s) => s.title === 'Modo sin conexión')
    expect(offline?.element).toBe(document.querySelector('[data-tour="sync"]'))
    expect(offline?.tooltipClass).toContain('tc-tour-tooltip--feature')
  })
})

/** Minimal stand-in for the sidebar: every link, the profile and the sign out button. */
function renderSidebarShell(hrefs: string[]) {
  document.body.innerHTML = `
    <header><div data-tour="sync"></div></header>
    <aside data-tour="nav">
      ${hrefs.map((h) => `<a href="${h}">${h}</a>`).join('')}
      <button data-tour="perfil">Perfil</button>
      <button data-tour="logout">Cerrar sesión</button>
    </aside>`
}

describe('tourService.resolveSteps on desktop (sidebar)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const desktopTitles = () => tourService.resolveSteps(true).map((s) => s.title)

  it('walks the sidebar top to bottom, then profile, sign out and the offline indicator', () => {
    renderSidebarShell(ALL_HREFS)
    expect(desktopTitles()).toEqual([
      '¡Hola!',
      'Tu menú',
      'Panel Central',
      'Animales',
      'Cultivos',
      'Producción',
      'Salud Animal',
      'Insumos',
      'Herramientas',
      'Finanzas',
      'Sedes',
      'Usuarios',
      'Suscripción',
      'Tu perfil',
      'Cerrar sesión',
      'Modo sin conexión',
      '¡Todo listo!',
    ])
  })

  it('walks the header controls left to right, including install and active facility', () => {
    document.body.innerHTML = `
      <header>
        <div data-tour="sync"></div>
        <button data-tour="global-search"></button>
        <button data-tour="install"></button>
        <a data-tour="docs"></a>
        <button data-tour="tour"></button>
        <button data-tour="facility"></button>
        <button data-tour="notifications"></button>
      </header>
      <a data-tour="whatsapp"></a>`
    expect(desktopTitles()).toEqual([
      '¡Hola!',
      'Modo sin conexión',
      'Buscador rápido',
      'Instalar TerraCore',
      'Documentación oficial',
      'Tour de la app',
      'Sede activa',
      'Notificaciones',
      'Soporte por WhatsApp',
      '¡Todo listo!',
    ])
    const agricolaText = tourService
      .resolveSteps(true, 'agricola')
      .map((s) => s.intro)
      .join(' ')
    expect(agricolaText).not.toMatch(/animales|vacunas|potrero|leche/i)
  })

  it('points the sidebar, not the bottom bar, and skips the "Más" step', () => {
    renderSidebarShell(ALL_HREFS)
    const steps = tourService.resolveSteps(true)
    expect(steps[1].element).toBe(document.querySelector('aside[data-tour="nav"]'))
    expect(steps.map((s) => s.title)).not.toContain('Más módulos')
  })

  it('covers the same modules and actions as the bottom menu tour', () => {
    renderSidebarShell(ALL_HREFS)
    const desktop = desktopTitles()
    renderShell(ALL_HREFS)
    const mobile = titles()
    expect([...desktop].sort()).toEqual([...mobile.filter((t) => t !== 'Más módulos')].sort())
  })

  it('does not find a bottom-menu link while the sidebar is the menu', () => {
    renderShell(['/panel', '/animales'])
    expect(desktopTitles()).not.toContain('Panel Central')
  })

  it('defaults to the bottom menu when the viewport cannot be measured', () => {
    renderShell(ALL_HREFS)
    expect(tourService.resolveSteps().map((s) => s.title)).toContain('Más módulos')
  })
})

describe('tour step icons', () => {
  it('gives every step an icon, the module ones from the menu', () => {
    for (const step of tourService.steps()) expect(step.icon, step.title).toBeTruthy()
    const byTitle = Object.fromEntries(tourService.steps().map((s) => [s.title, s.icon]))
    expect(byTitle['Animales']).toBe('beef')
    expect(byTitle['Finanzas']).toBe('dollar-sign')
  })
})

describe('welcome', () => {
  it('greets by first name, escaped, with the TerraCore logo and the tagline', () => {
    const [welcome] = tourService.resolveSteps(true, null, 'Ana <b>')
    expect(welcome.title).toBe('¡Hola, Ana &#60;b&#62;!')
    expect(welcome.icon).toBe(TERRACORE_ICON)
    expect(welcome.intro).toContain('Bienvenid@ a TerraCore | Campo inteligente')
    expect(tourService.resolveSteps(true)[0].title).toBe('¡Hola!')
  })
})
