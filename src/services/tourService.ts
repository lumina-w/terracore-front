const TOUR_FLAG = 'tc_tour_seen'

export interface TourStep {
  element?: string
  intro: string
  position?: 'top' | 'bottom' | 'left' | 'right' | 'floating'
  title?: string
}

export const tourService = {
  hasSeenTour: (): boolean => localStorage.getItem(TOUR_FLAG) === 'true',
  markTourSeen: (): void => { localStorage.setItem(TOUR_FLAG, 'true') },
  resetTour: (): void => { localStorage.removeItem(TOUR_FLAG) },

  steps: (): TourStep[] => [
    {
      element: 'aside img[alt="TerraCore"]',
      title: '¡Bienvenido a TerraCore!',
      intro: 'Plataforma de gestión agropecuaria inteligente. En pocos pasos te mostramos lo esencial.',
      position: 'right',
    },
    {
      element: 'a[href="/dashboard"]',
      title: 'Panel Central',
      intro: 'Aquí ves el resumen ejecutivo de tu finca: animales, producción, inventario y alertas en tiempo real.',
      position: 'right',
    },
    {
      element: '[data-tour="kpi-animales"]',
      title: 'Animales activos',
      intro: 'Total de animales con buena salud en tu hato. Haz clic para ver el listado completo.',
      position: 'bottom',
    },
    {
      element: '[data-tour="kpi-produccion"]',
      title: 'Producción mensual',
      intro: 'Volumen total registrado este mes comparado con el mes anterior.',
      position: 'bottom',
    },
    {
      element: '[data-tour="kpi-alertas"]',
      title: 'Alertas de stock',
      intro: 'Insumos que están en nivel crítico y necesitan reorden urgente.',
      position: 'bottom',
    },
    {
      element: 'a[href="/animales"]',
      title: 'Módulo Animales',
      intro: 'Registra, edita y consulta cada animal de tu finca con código, raza, peso y estado sanitario.',
      position: 'right',
    },
    {
      element: 'a[href="/insumos"]',
      title: 'Módulo Insumos',
      intro: 'Control de inventario: alimentos, medicamentos, fertilizantes. Recibe alertas cuando el stock baje del mínimo.',
      position: 'right',
    },
    {
      element: 'a[href="/produccion"]',
      title: 'Módulo Producción',
      intro: 'Registra batches de leche, huevos, carne y más. Visualiza tendencias de los últimos 6 meses.',
      position: 'right',
    },
    {
      element: 'a[href="/salud-animal"]',
      title: 'Salud Animal',
      intro: 'Programa vacunas, lleva seguimiento sanitario y recibe alertas antes de que venzan los tratamientos.',
      position: 'right',
    },
    {
      title: '¡Todo listo!',
      intro: '<strong>Empieza registrando tu primer animal.</strong><br/><br/>Si tienes dudas, haz clic en el botón <strong>?</strong> del encabezado para repetir este tour en cualquier momento.',
    },
  ],
}
