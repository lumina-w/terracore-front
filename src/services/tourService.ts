const TOUR_FLAG = 'tc_tour_seen'

/** Below this width the sidebar is a drawer, same breakpoint as AppLayout. */
export const MOBILE_BREAKPOINT = 768

export interface TourStep {
  /** CSS selector of the target. No selector means a centered, floating step. */
  element?: string
  intro: string
  position?: 'top' | 'bottom' | 'left' | 'right' | 'floating' | 'bottom-right-aligned'
  title?: string
  tooltipClass?: string
  highlightClass?: string
  /** Only shown below MOBILE_BREAKPOINT, where the sidebar hides behind the menu button. */
  mobileOnly?: boolean
}

export interface ResolvedTourStep extends Omit<TourStep, 'element' | 'mobileOnly'> {
  element?: Element
}

const offlineIntro = [
  '<span class="tc-tour-badge">Funciona sin internet</span>',
  'Registra animales, insumos y producción aunque estés en el potrero sin señal. Los cambios se guardan en tu dispositivo y se sincronizan solos al volver la conexión.',
  '<ul class="tc-tour-legend">',
  '<li><span class="tc-tour-dot tc-tour-dot--ok"></span>Todo sincronizado</li>',
  '<li><span class="tc-tour-dot tc-tour-dot--pending"></span>Cambios pendientes por subir</li>',
  '<li><span class="tc-tour-dot tc-tour-dot--off"></span>Sin conexión, trabajando local</li>',
  '</ul>',
].join('')

/**
 * Every step of the tour, in the order the user sees it: top to bottom of the
 * sidebar, then the offline indicator. Steps whose target is not on screen
 * (a module gated by role, plan or operation type) are dropped at start.
 */
const ALL_STEPS: TourStep[] = [
  {
    title: '¡Bienvenido a TerraCore!',
    intro:
      'Tu plataforma de gestión agropecuaria. Te mostramos en un minuto cada módulo del menú y cómo trabajar sin conexión.',
  },
  {
    element: '[data-tour="menu"]',
    title: 'Tu menú',
    intro: 'Toca este botón para abrir el menú lateral con todos los módulos. Veámoslos uno a uno.',
    position: 'bottom',
    mobileOnly: true,
  },
  {
    element: 'aside a[href="/panel"]',
    title: 'Panel Central',
    intro:
      'Resumen de tu operación: indicadores clave, alertas de stock y vacunas, y la tendencia de producción.',
    position: 'right',
  },
  {
    element: 'aside a[href="/animales"]',
    title: 'Animales',
    intro: 'Registra y consulta cada animal con su código, raza, peso y estado sanitario.',
    position: 'right',
  },
  {
    element: 'aside a[href="/cultivos"]',
    title: 'Cultivos',
    intro: 'Lleva tus lotes sembrados: cultivo, área, fecha de siembra y estado hasta la cosecha.',
    position: 'right',
  },
  {
    element: 'aside a[href="/insumos"]',
    title: 'Insumos',
    intro:
      'Inventario de alimentos, medicamentos y fertilizantes, con alertas cuando el stock baja del mínimo.',
    position: 'right',
  },
  {
    element: 'aside a[href="/herramientas"]',
    title: 'Herramientas',
    intro: 'Controla equipos y herramientas de la finca, su estado y dónde están.',
    position: 'right',
  },
  {
    element: 'aside a[href="/produccion"]',
    title: 'Producción',
    intro: 'Registra lotes de leche, huevos, carne o cosecha y mira cómo evolucionan mes a mes.',
    position: 'right',
  },
  {
    element: 'aside a[href="/salud-animal"]',
    title: 'Salud Animal',
    intro:
      'Programa vacunas y tratamientos, y recibe avisos antes de que venzan las próximas dosis.',
    position: 'right',
  },
  {
    element: 'aside a[href="/usuarios"]',
    title: 'Usuarios',
    intro: 'Invita a tu equipo y define qué puede hacer cada persona: administrador u operario.',
    position: 'right',
  },
  {
    element: 'aside a[href="/sedes"]',
    title: 'Sedes',
    intro: 'Administra tus fincas o sedes y filtra toda la información por cada una.',
    position: 'right',
  },
  {
    element: 'aside a[href="/finanzas"]',
    title: 'Finanzas',
    intro:
      'Ingresos, costos, compras, pérdidas y rentabilidad por lote para saber cuánto deja cada actividad.',
    position: 'right',
  },
  {
    element: 'aside a[href="/suscripcion"]',
    title: 'Suscripción',
    intro: 'Consulta tu plan, tus días de prueba, tu método de pago y el historial de cobros.',
    position: 'right',
  },
  {
    element: '[data-tour="perfil"]',
    title: 'Tu perfil',
    intro: 'Actualiza tu nombre, cargo y contraseña. Desde aquí también cierras sesión.',
    position: 'right',
  },
  {
    element: '[data-tour="sync"]',
    title: 'Modo sin conexión',
    intro: offlineIntro,
    position: 'bottom-right-aligned',
    tooltipClass: 'tc-tour-tooltip tc-tour-tooltip--feature',
    highlightClass: 'tc-tour-highlight tc-tour-highlight--feature',
  },
  {
    title: '¡Todo listo!',
    intro:
      '<strong>Empieza por el módulo que más usas.</strong><br/><br/>Si tienes dudas, haz clic en el botón <strong>?</strong> del encabezado para repetir este tour cuando quieras.',
  },
]

/** First match that is actually laid out, e.g. the profile button of the current sidebar mode. */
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

  /** Steps for the current viewport, with their targets looked up in the DOM. */
  resolveSteps: (isMobile: boolean): ResolvedTourStep[] =>
    ALL_STEPS.flatMap((step) => {
      const { element, mobileOnly, ...rest } = step
      if (mobileOnly && !isMobile) return []
      if (!element) return [rest]
      const target = findTarget(element)
      return target ? [{ ...rest, element: target }] : []
    }),
}
