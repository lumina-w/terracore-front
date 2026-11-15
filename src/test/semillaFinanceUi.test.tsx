import { describe, it, expect, vi, beforeEach } from 'vitest'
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
vi.mock('@/lib/db', async () => (await import('./fakeDexie')).fakeDbModule())

import { fetchWithAuth } from '@/services/auth'
import { SummaryTab } from '@/features/finance/SummaryTab'
import { ProfitabilityTab } from '@/features/finance/ProfitabilityTab'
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
    expect(screen.getByText('Ventas registradas')).toBeInTheDocument()
    expect(screen.getByText('Ventas de animales')).toBeInTheDocument()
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
  beforeEach(() => vi.mocked(fetchWithAuth).mockReset())

  it('is a tab of the plan and lists the crops, without the batch costs', async () => {
    expect(visibleFinanceTabs('semilla').map((t) => t.key)).toContain('rentabilidad')
    vi.mocked(fetchWithAuth).mockImplementation(
      async (url) =>
        ({
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () =>
            String(url).includes('/finance/batch-costs/')
              ? []
              : {
                  facility: null,
                  count: 1,
                  results: [
                    {
                      crop: 'c1',
                      code: 'CAF-001',
                      type: 'cafe',
                      variety: 'Castillo',
                      status: 'activo',
                      planting_date: '2026-09-01',
                      area_hectares: '2.50',
                      facility: null,
                      batches: 2,
                      ingresos: '50.00',
                      costo_siembra: '450.00',
                      costo_mantenimiento: '100.00',
                      costo_insumos: '25.00',
                      costos_total: '575.00',
                      utilidad: '-525.00',
                      margen_pct: '-1050.00',
                    },
                  ],
                  calculo: {},
                },
        }) as unknown as Response,
    )

    const { unmount } = render(<ProfitabilityTab planLevel="semilla" />)

    expect(await screen.findByText('CAF-001')).toBeInTheDocument()
    expect(screen.getByText('Rentabilidad por cultivo')).toBeInTheDocument()
    const urls = vi.mocked(fetchWithAuth).mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/finance/crop-profitability/'))).toBe(true)
    // Per-batch profitability is Profesional: Semilla never asks for it.
    expect(urls.some((u) => u.includes('/finance/batch-costs/'))).toBe(false)
    expect(screen.queryByText('Rentabilidad por lote')).toBeNull()
    unmount()

    render(<ProfitabilityTab planLevel="profesional" />)
    expect(await screen.findByText('Rentabilidad por lote')).toBeInTheDocument()
    const proUrls = vi.mocked(fetchWithAuth).mock.calls.map((c) => String(c[0]))
    expect(proUrls.some((u) => u.includes('/finance/batch-costs/'))).toBe(true)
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
