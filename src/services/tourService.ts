import { showsAnimals, showsCrops, type OperationType } from '@/lib/operation'

const TOUR_FLAG = 'tc_tour_seen'

/** The breakpoint where the sidebar replaces the bottom menu (Tailwind `lg`). */
export const DESKTOP_QUERY = '(min-width: 1024px)'

/** True on a screen wide enough for the sidebar; false where the bottom menu is used. */
export const isDesktopViewport = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia(DESKTOP_QUERY).matches

/** Where a module link lives on desktop: the sidebar. */
const sidebarLink = (href: string) => `aside[data-tour="nav"] a[href="${href}"]`

/**
 * Where a module link lives on mobile: the bottom bar (the three tabs) or the
 * "Más" sheet (everything else). Which modules are tabs depends on the tenant,
 * so the selector accepts either.
 */
const navLink = (href: string) =>
  `nav[data-tour="nav"] a[href="${href}"], [data-nav-sheet] a[href="${href}"]`

/** `icon` of a step that shows the TerraCore logo instead of a lucide icon. */
export const TERRACORE_ICON = 'terracore'

/** The title is drawn as HTML by intro.js: a name typed by the user goes in as text. */
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** "¡Hola, Ana!", or "¡Hola!" while the name is unknown. */
export const greeting = (firstName: string): string => {
  const name = firstName.trim()
  return name ? `¡Hola, ${escapeHtml(name)}!` : '¡Hola!'
}

/** Text of a step, fixed or written for what the tenant produces. */
type StepText = string | ((operation: OperationType | null) => string)

export interface TourStep {
  /** CSS selector of the target. No selector means a centered, floating step. */
  element?: string
  intro: StepText
  position?: 'top' | 'bottom' | 'left' | 'right' | 'floating' | 'bottom-right-aligned'
  title?: string
  /** Lucide icon drawn next to the title; a module step uses its menu icon (`navigation.ts`). */
  icon?: string
  tooltipClass?: string
  highlightClass?: string
  /**
   * Sort key for `resolveSteps`: the bar steps come before the sheet ones, so
   * the sheet opens once instead of flipping for every module.
   */
  order?: number
  /** Only on the bottom menu (below the desktop breakpoint). */
  mobileOnly?: boolean
  /** What changes on desktop, where the target is in the sidebar instead. */
  desktop?: { element?: string; intro?: string; position?: TourStep['position'] }
  /**
   * The operation-type axis the step belongs to. A ganadera tenant gets no
   * Cultivos step and an agrícola one no Animales or Salud Animal, even while
   * the menu still shows them because the status has not loaded yet.
   */
  needs?: 'animals' | 'crops'
  /** The welcome: its title greets the user by first name ("¡Hola, Ana!"). */
  greet?: boolean
}

export interface ResolvedTourStep extends Omit<
  TourStep,
  'element' | 'order' | 'desktop' | 'needs' | 'intro' | 'greet'
> {
  element?: Element
  intro: string
}

/** The modules of the tenant, in menu order, for the offline step. */
function moduleList(operation: OperationType | null): string {
  const animals = showsAnimals(operation)
  const crops = showsCrops(operation)
  return [
    animals && 'animales',
    crops && 'cultivos',
    'producción',
    animals && 'salud animal',
    'insumos',
    'herramientas',
    'finanzas',
    'sedes',
    'usuarios y más',
  ]
    .filter(Boolean)
    .join(', ')
}

/** Picks the phrase for a ganadera, an agrícola or a mixta operation. */
function byOperation(
  operation: OperationType | null,
  text: { ganadera: string; agricola: string; mixta: string },
): string {
  if (operation === 'ganadera' || operation === 'agricola') return text[operation]
  return text.mixta
}

const offlineIntro = (operation: OperationType | null) =>
  [
    '<span class="tc-tour-badge">Funciona sin internet</span>',
    `Todos los módulos funcionan aunque estés ${byOperation(operation, {
      ganadera: 'en el potrero',
      agricola: 'en el cultivo',
      mixta: 'en el potrero o en el cultivo',
    })} sin señal: ${moduleList(operation)}. Los cambios se guardan en tu dispositivo y se sincronizan solos al volver la conexión. Lo único que necesita internet es pagar con tarjeta.`,
    '<ul class="tc-tour-legend">',
    '<li><span class="tc-tour-dot tc-tour-dot--ok"></span>Todo sincronizado</li>',
    '<li><span class="tc-tour-dot tc-tour-dot--pending"></span>Cambios pendientes por subir</li>',
    '<li><span class="tc-tour-dot tc-tour-dot--off"></span>Sin conexión, trabajando local</li>',
    '</ul>',
  ].join('')

/**
 * Every step of the tour, the same modules and actions on both menus.
 *
 * Desktop (sidebar): welcome, the sidebar, each module top to bottom, profile,
 * sign out, the offline indicator, and the end.
 *
 * Mobile (bottom menu with a "Más" sheet): welcome, the bar and the modules in
 * it, the "Más" button, the modules in the sheet, profile and sign out (both in
 * the sheet), the offline indicator, and the end.
 *
 * The array is in desktop order and `order` keys the mobile one. Steps whose
 * target is not on screen (a module gated by role, plan or operation type) are
 * dropped at start.
 */
const ALL_STEPS: TourStep[] = [
  {
    title: '¡Hola!',
    icon: TERRACORE_ICON,
    greet: true,
    intro:
      '<span class="tc-tour-tagline">Bienvenid@ a TerraCore | Campo inteligente</span>Tu plataforma de gestión agropecuaria. Te mostramos en un minuto cada módulo del menú, las herramientas del encabezado y cómo trabajar sin conexión.',
    order: 0,
  },
  {
    element: 'nav[data-tour="nav"]',
    title: 'Tu menú',
    icon: 'panel-left',
    intro:
      'Este menú inferior es tu forma de moverte por la plataforma. Los módulos que más usas están a la mano y el resto en "Más".',
    position: 'top',
    desktop: {
      element: 'aside[data-tour="nav"]',
      intro:
        'Este menú lateral tiene todos los módulos de la plataforma, tu perfil y el cierre de sesión. Puedes contraerlo desde el botón del encabezado cuando necesites más espacio.',
      position: 'right',
    },
    order: 1,
  },
  {
    element: navLink('/panel'),
    desktop: { element: sidebarLink('/panel'), position: 'right' },
    title: 'Panel Central',
    icon: 'layout-dashboard',
    intro: (operation) =>
      showsAnimals(operation)
        ? 'Resumen de tu operación: indicadores clave, alertas de stock y vacunas, y la tendencia de producción.'
        : 'Resumen de tu operación: indicadores clave, alertas de stock y la tendencia de producción.',
    position: 'top',
  },
  {
    element: navLink('/animales'),
    desktop: { element: sidebarLink('/animales'), position: 'right' },
    title: 'Animales',
    icon: 'beef',
    intro: 'Registra y consulta cada animal con su código, raza, peso y estado sanitario.',
    position: 'top',
    needs: 'animals',
  },
  {
    element: navLink('/cultivos'),
    desktop: { element: sidebarLink('/cultivos'), position: 'right' },
    title: 'Cultivos',
    icon: 'sprout',
    intro: 'Lleva tus lotes sembrados: cultivo, área, fecha de siembra y estado hasta la cosecha.',
    position: 'top',
    needs: 'crops',
  },
  {
    element: navLink('/produccion'),
    desktop: { element: sidebarLink('/produccion'), position: 'right' },
    title: 'Producción',
    icon: 'trending-up',
    intro: (operation) =>
      `Registra lotes de ${byOperation(operation, {
        ganadera: 'leche, huevos o carne',
        agricola: 'cosecha, frutas, hortalizas o café',
        mixta: 'leche, huevos, carne o cosecha',
      })} y mira cómo evolucionan mes a mes.`,
    position: 'top',
  },
  {
    element: navLink('/salud-animal'),
    desktop: { element: sidebarLink('/salud-animal'), position: 'right' },
    title: 'Salud Animal',
    icon: 'stethoscope',
    intro:
      'Programa vacunas y tratamientos, y recibe avisos antes de que venzan las próximas dosis.',
    position: 'top',
    needs: 'animals',
  },
  {
    element: '[data-tour="more"]',
    title: 'Más módulos',
    icon: 'ellipsis',
    intro: 'Toca "Más" para abrir el resto de módulos, tu perfil y el cierre de sesión. Veámoslos.',
    position: 'top',
    mobileOnly: true,
    order: 3,
  },
  {
    element: navLink('/insumos'),
    desktop: { element: sidebarLink('/insumos'), position: 'right' },
    title: 'Insumos',
    icon: 'package',
    intro: (operation) =>
      `Inventario de ${byOperation(operation, {
        ganadera: 'alimentos, medicamentos y suplementos',
        agricola: 'semillas, fertilizantes y agroquímicos',
        mixta: 'alimentos, medicamentos y fertilizantes',
      })}, con alertas cuando el stock baja del mínimo.`,
    position: 'top',
  },
  {
    element: navLink('/herramientas'),
    desktop: { element: sidebarLink('/herramientas'), position: 'right' },
    title: 'Herramientas',
    icon: 'wrench',
    intro: 'Controla equipos y herramientas de la finca, su estado, mantenimientos y dónde están.',
    position: 'top',
  },
  {
    element: navLink('/finanzas'),
    desktop: { element: sidebarLink('/finanzas'), position: 'right' },
    title: 'Finanzas',
    icon: 'dollar-sign',
    intro:
      'Ingresos, costos, compras, pérdidas y rentabilidad por lote para saber cuánto deja cada actividad.',
    position: 'top',
  },
  {
    element: navLink('/sedes'),
    desktop: { element: sidebarLink('/sedes'), position: 'right' },
    title: 'Sedes',
    icon: 'map-pin',
    intro: 'Administra tus fincas o sedes y filtra toda la información por cada una.',
    position: 'top',
  },
  {
    element: navLink('/usuarios'),
    desktop: { element: sidebarLink('/usuarios'), position: 'right' },
    title: 'Usuarios',
    icon: 'users',
    intro: 'Invita a tu equipo y define qué puede hacer cada persona: administrador u operario.',
    position: 'top',
  },
  {
    element: navLink('/suscripcion'),
    desktop: { element: sidebarLink('/suscripcion'), position: 'right' },
    title: 'Suscripción',
    icon: 'credit-card',
    intro: 'Consulta tu plan, tus días de prueba, tu método de pago y el historial de cobros.',
    position: 'top',
  },
  {
    element: '[data-tour="perfil"]',
    title: 'Tu perfil',
    icon: 'user-round',
    intro: 'Actualiza tu foto, nombre, cargo y contraseña desde aquí.',
    position: 'top',
    desktop: { position: 'right' },
    order: 5,
  },
  {
    element: '[data-tour="logout"]',
    title: 'Cerrar sesión',
    icon: 'log-out',
    intro:
      'Cierra tu sesión cuando termines. Tu sesión se mantiene abierta aunque no tengas internet, así que solo hace falta si compartes el dispositivo.',
    position: 'top',
    order: 5.5,
  },
  {
    element: '[data-tour="sync"]',
    title: 'Modo sin conexión',
    icon: 'cloud-off',
    intro: offlineIntro,
    position: 'bottom-right-aligned',
    tooltipClass: 'tc-tour-tooltip tc-tour-tooltip--feature',
    highlightClass: 'tc-tour-highlight tc-tour-highlight--feature',
    order: 6,
  },
  {
    element: '[data-tour="global-search"]',
    title: 'Buscador rápido',
    icon: 'search',
    intro:
      'Encuentra y salta directo a cualquier módulo, pestaña, sección o recurso. También puedes abrirlo en cualquier momento con <strong>Ctrl + K</strong> (o <strong>⌘ + K</strong> en Mac).',
    position: 'bottom-right-aligned',
    order: 6.1,
  },
  {
    element: '[data-tour="install"]',
    title: 'Instalar TerraCore',
    icon: 'download',
    intro:
      'Descarga e instala TerraCore en tu celular o computador para abrirla como aplicación directa y trabajar con mayor comodidad, incluso sin conexión.',
    position: 'bottom-right-aligned',
    order: 6.2,
  },
  {
    element: '[data-tour="docs"]',
    title: 'Documentación oficial',
    icon: 'book-open',
    intro:
      'Abre la documentación oficial de TerraCore para consultar guías paso a paso sobre cada módulo.',
    position: 'bottom-right-aligned',
    order: 6.3,
  },
  {
    element: '[data-tour="tour"]',
    title: 'Tour de la app',
    icon: 'circle-help',
    intro: 'Vuelve a ver este tour guiado en cualquier momento desde este botón.',
    position: 'bottom-right-aligned',
    order: 6.4,
  },
  {
    element: '[data-tour="facility"]',
    title: 'Sede activa',
    icon: 'map-pin',
    intro:
      'Consulta en qué sede estás trabajando y, si tienes varias fincas o sedes, cambia entre ellas o mira todas consolidadas.',
    position: 'bottom-right-aligned',
    order: 6.5,
  },
  {
    element: '[data-tour="notifications"]',
    title: 'Notificaciones',
    icon: 'bell',
    intro: (operation) =>
      showsAnimals(operation)
        ? 'Revisa aquí tus alertas de stock mínimo, vacunas próximas y actividad reciente de la finca.'
        : 'Revisa aquí tus alertas de stock mínimo y actividad reciente de la finca.',
    position: 'bottom-right-aligned',
    order: 6.6,
  },
  {
    element: '[data-tour="whatsapp"]',
    title: 'Soporte por WhatsApp',
    icon: 'message-circle',
    intro: 'Escríbenos directamente por WhatsApp si necesitas ayuda con tu cuenta o tus registros.',
    position: 'top',
    order: 6.7,
  },
  {
    title: '¡Todo listo!',
    icon: 'circle-check',
    intro:
      '<strong>Empieza por el módulo que más usas.</strong><br/><br/>Si tienes dudas, haz clic en el botón <strong>?</strong> del encabezado para repetir este tour cuando quieras.',
    order: 7,
  },
]

/** First match that is actually laid out, e.g. the profile button of the menu on screen. */
function findTarget(selector: string): Element | null {
  const matches = Array.from(document.querySelectorAll(selector))
  if (matches.length === 0) return null
  return matches.find((el) => el.getClientRects().length > 0) ?? matches[0]
}

export const tourService = {
  hasSeenTour: (): boolean => localStorage.getItem(TOUR_FLAG) === 'true',
  markTourSeen: (): void => {
    localStorage.setItem(TOUR_FLAG, 'true')
  },
  resetTour: (): void => {
    localStorage.removeItem(TOUR_FLAG)
  },

  steps: (): TourStep[] => ALL_STEPS,

  /**
   * Steps for the current menu, with their targets looked up in the DOM, in
   * tour order. On desktop that is the array order. On mobile a module step has
   * no fixed place (a tab or the sheet), so it sorts by where it was found: bar
   * modules before the "Más" step, sheet modules after it.
   *
   * `operation` is what the tenant produces (null while unknown, which reads as
   * mixta): it drops the steps of the other axis and words the texts for it. `firstName`
   * goes in the welcome's title.
   */
  resolveSteps: (
    isDesktop: boolean = isDesktopViewport(),
    operation: OperationType | null = null,
    firstName = '',
  ): ResolvedTourStep[] =>
    ALL_STEPS.flatMap((step, index) => {
      const { element, order, mobileOnly, desktop, needs, intro, greet, ...base } = step
      if (greet) base.title = greeting(firstName)
      if (isDesktop && mobileOnly) return []
      if (needs === 'animals' && !showsAnimals(operation)) return []
      if (needs === 'crops' && !showsCrops(operation)) return []
      const rest = { ...base, intro: typeof intro === 'function' ? intro(operation) : intro }
      const { element: desktopElement, ...desktopRest } = desktop ?? {}
      const shown = isDesktop ? { ...rest, ...desktopRest } : rest
      const selector = isDesktop ? (desktopElement ?? element) : element
      if (!selector) return [{ step: shown, key: isDesktop ? index : (order ?? index) }]
      const target = findTarget(selector)
      if (!target) return []
      if (isDesktop) return [{ step: { ...shown, element: target }, key: index }]
      const inSheet = Boolean(target.closest('[data-nav-sheet]'))
      const key = order ?? (inSheet ? 4 : 2) + index / 1000
      return [{ step: { ...shown, element: target }, key }]
    })
      .sort((a, b) => a.key - b.key)
      .map(({ step }) => step),
}
