import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('@/services/auth', () => ({ fetchWithAuth: vi.fn(), fetchAllPages: vi.fn() }))
vi.mock('@/context/facility-context', () => ({
  useActiveFacility: () => ({ facilityId: null, activeFacility: null, facilities: [] }),
}))
vi.mock('@/hooks/useOnlineStatus', () => ({ useOnlineStatus: () => true }))
// A crops-only farm: the animal section has its own test (financeAnimalProfitability).
vi.mock('@/hooks/useModuleAccess', () => ({
  useModuleAccess: () => ({ crops: true, animals: false }),
}))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { SummaryTab } from '@/features/finance/SummaryTab'
import { visibleFinanceTabs } from '@/features/finance/tabs'
import type { FinanceSummary } from '@/features/finance/types'

const SEMILLA: FinanceSummary = {
  mes: 'septiembre 2026',
  period_start: '2026-09-01',
  period_end: '2026-09-30',
  plan_level: 'semilla',
  ingresos_mes: 1_530,
  ingresos_produccion: 30,
  ingresos_animales: 1_500,
  ingresos_detalle: { leche: 30 },
  gastos_salud_mes: 40,
  utilidad_estimada: -448,
  valor_inventario: 200,
  valor_herramientas: 0,
  herramientas_aplica: false,
  valor_hato: 1_300,
  patrimonio_estimado: 1_500,
  gastos: { animales: 1_200, insumos: 180, salud: 40, cultivos: 550, produccion: 8, total: 1_978 },
  calculo: {
    'gastos.animales': { label: 'Animales', formula: 'Texto claro de animales del servidor.' },
  },
}

describe('Resumen on Semilla', () => {
  it('shows income by origin, the five expense categories, the profit and the equity', () => {
    render(<SummaryTab summary={SEMILLA} />)
    expect(screen.getByText('Total lotes de producción vendidos')).toBeInTheDocument()
    expect(screen.getAllByText('Animales vendidos').length).toBeGreaterThan(0)
    expect(screen.getByText('Desglose del resultado')).toBeInTheDocument()
    for (const label of [
      'Animales',
      'Insumos consumidos',
      'Salud animal',
      'Cultivos',
      'Costo de lo vendido',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0)
    }
    expect(screen.getAllByText('Total gastos')[0].parentElement).toHaveTextContent('1.978')
    expect(screen.getAllByText('Resultado de la operación')).not.toHaveLength(0)
    expect(screen.getByText('Valor actual de tu finca')).toBeInTheDocument()
    // Herramientas is not part of Semilla
    expect(screen.queryByText('Mantenimiento de herramientas')).toBeNull()
    expect(screen.queryByText('Equipos')).toBeNull()
  })
})

describe('Rentabilidad on Semilla', () => {
  it('is not a tab of the plan, trial included: it starts at Profesional', () => {
    expect(visibleFinanceTabs('semilla').map((t) => t.key)).not.toContain('rentabilidad')
    expect(visibleFinanceTabs('profesional').map((t) => t.key)).toContain('rentabilidad')
  })
})

describe('Resumen cards', () => {
  it('are the shared summary row, with its toggle for the detail of every card', async () => {
    render(<SummaryTab summary={SEMILLA} />)
    expect(screen.getByLabelText('De dónde salen los ingresos')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ver resumen' }))
    expect(screen.getByRole('button', { name: 'Colapsar resumen' })).toBeInTheDocument()
  })
})
