import { describe, it, expect, afterEach } from 'vitest'
import { tourService } from '@/services/tourService'

const ALL_HREFS = [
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
]

/** Minimal stand-in for AppLayout + SidebarNav: header controls and the visible nav links. */
function renderShell(hrefs: string[]) {
  document.body.innerHTML = `
    <aside>
      ${hrefs.map((h) => `<a href="${h}">${h}</a>`).join('')}
      <button data-tour="perfil">Perfil</button>
    </aside>
    <header>
      <button data-tour="menu">Menú</button>
      <div data-tour="sync"></div>
    </header>`
}

const titles = (isMobile: boolean) => tourService.resolveSteps(isMobile).map((s) => s.title)

describe('tourService.resolveSteps', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('walks every sidebar module top to bottom, then profile and offline mode', () => {
    renderShell(ALL_HREFS)
    expect(titles(false)).toEqual([
      '¡Bienvenido a TerraCore!',
      'Panel Central',
      'Animales',
      'Cultivos',
      'Insumos',
      'Herramientas',
      'Producción',
      'Salud Animal',
      'Usuarios',
      'Sedes',
      'Finanzas',
      'Suscripción',
      'Tu perfil',
      'Modo sin conexión',
      '¡Todo listo!',
    ])
  })

  it('gives every step a description', () => {
    renderShell(ALL_HREFS)
    for (const step of tourService.resolveSteps(true)) {
      expect(step.intro.length).toBeGreaterThan(20)
    }
  })

  it('points the menu button first on mobile, right after the welcome', () => {
    renderShell(ALL_HREFS)
    const [, menu, panel] = tourService.resolveSteps(true)
    expect(menu.title).toBe('Tu menú')
    expect(menu.element).toBe(document.querySelector('[data-tour="menu"]'))
    expect(panel.title).toBe('Panel Central')
    expect(titles(false)).not.toContain('Tu menú')
  })

  it('skips the modules the sidebar hides for an agrícola operator', () => {
    renderShell(['/panel', '/cultivos', '/insumos', '/produccion'])
    const shown = titles(false)
    expect(shown).toContain('Cultivos')
    for (const hidden of ['Animales', 'Salud Animal', 'Usuarios', 'Finanzas', 'Suscripción']) {
      expect(shown).not.toContain(hidden)
    }
  })

  it('always highlights the offline indicator as a feature', () => {
    renderShell(['/panel'])
    const offline = tourService.resolveSteps(false).find((s) => s.title === 'Modo sin conexión')
    expect(offline?.element).toBe(document.querySelector('[data-tour="sync"]'))
    expect(offline?.tooltipClass).toContain('tc-tour-tooltip--feature')
  })
})
