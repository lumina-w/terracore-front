import { describe, it, expect } from 'vitest'

// Every module opens with the same summary row: SummaryCards holding KpiCards with
// their distribution bar and chips (KpiDistribution) or their record list.
const SUMMARIES: Record<string, string> = {
  'src/features/dashboard/dashboard-page.tsx': 'dashboard-page',
  'src/components/animals/AnimalsSummaryCards.tsx': 'Animales',
  'src/components/crops/CropsSummaryCards.tsx': 'Cultivos',
  'src/components/supplies/SuppliesSummaryCards.tsx': 'Insumos',
  'src/components/SaludAnimal/HealthSummaryCards.tsx': 'Salud animal',
  'src/features/produccion/produccion-page.tsx': 'Producción',
  'src/features/finance/SummaryTab.tsx': 'Finanzas',
  'src/features/herramientas/herramientas-page.tsx': 'Herramientas',
  'src/features/usuarios/usuarios-page.tsx': 'Usuarios',
  'src/features/facilities/facilities-page.tsx': 'Sedes',
  'src/features/notifications/NotificationsPage.tsx': 'Notificaciones',
}

const SOURCES = import.meta.glob(['/src/**/*.tsx', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('every module opens with the shared summary', () => {
  it.each(Object.entries(SUMMARIES))('%s (%s) uses SummaryCards and KpiCard in full', (file) => {
    const src = SOURCES[`/${file}`]
    expect(src).toBeDefined()
    expect(src).toMatch(/<SummaryCards\b/)
    expect(src).toMatch(/<KpiCard\b/)
    expect(src).toMatch(/<KpiDistribution\b|<KpiRowList\b/)
  })
})
