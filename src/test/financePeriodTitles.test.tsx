import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/hooks/useFinance', () => ({
  useFinanceSummary: vi.fn(() => ({
    summary: {
      plan_level: 'semilla',
      calculo: 'estimado',
      ingresos_mes: 120000,
      ingresos_produccion: 120000,
      ingresos_animales: 0,
      gastos_salud_mes: 20000,
      utilidad_estimada: 100000,
      patrimonio_estimado: 500000,
      gastos: {
        total: 20000,
        animales: 0,
        insumos: 0,
        salud: 20000,
        cultivos: 0,
        produccion: 0,
        personal: 0,
        otros: 0,
      },
      ingresos_detalle: { leche: 120000 },
    },
    loading: false,
    error: null,
  })),
}))

import { SummaryTab } from '@/features/finance/SummaryTab'
import { FinanceChartCard } from '@/components/dashboard/FinanceChartCard'
import { FinancePeriodProvider, useFinancePeriod } from '@/features/finance/useFinancePeriod'
import {
  LIST_PERIODS,
  PERIODS,
  fmtSlashDate,
  historyPeriodTitleSuffix,
  inPeriodPhrase,
  monthsInRange,
  periodRange,
  periodTitleSuffix,
} from '@/features/finance/summaryPeriod'

describe('summaryPeriod helpers', () => {
  it('formatea fechas y sufijos según el período', () => {
    expect(fmtSlashDate('2026-11-01')).toBe('01/11/2026')
    expect(PERIODS.map((p) => p.label)).toEqual([
      'Este mes',
      'Mes anterior',
      'Este semestre',
      'Este año',
      'Personalizado',
    ])
    expect(LIST_PERIODS.map((p) => p.label)).toEqual([
      'Este mes',
      'Mes anterior',
      'Este semestre',
      'Este año',
      'Todo',
      'Personalizado',
    ])
    expect(periodRange('semester', '2026-11-16', { from: '', to: '' })).toEqual({
      start: '2026-07-01',
      end: '2026-11-16',
    })
    expect(periodRange('semester', '2026-03-10', { from: '', to: '' })).toEqual({
      start: '2026-01-01',
      end: '2026-03-10',
    })
    expect(periodTitleSuffix('month')).toBe('de este mes')
    expect(periodTitleSuffix('last_month')).toBe('del mes anterior')
    expect(periodTitleSuffix('semester')).toBe('de este semestre')
    expect(periodTitleSuffix('year')).toBe('de este año')
    expect(periodTitleSuffix('all')).toBe('en total')
    expect(periodTitleSuffix('custom', { from: '2026-11-01', to: '2026-11-30' })).toBe(
      'del período (01/11/2026 - 30/11/2026)',
    )
    expect(inPeriodPhrase('month')).toBe('en este mes')
    expect(inPeriodPhrase('semester')).toBe('en este semestre')
    expect(inPeriodPhrase('custom', { from: '2026-11-01', to: '2026-11-30' })).toBe(
      'en el período (01/11/2026 - 30/11/2026)',
    )
    expect(historyPeriodTitleSuffix('custom', { from: '2026-11-01', to: '2026-11-30' })).toBe(
      'del período (01/11/2026 - 30/11/2026)',
    )
    expect(monthsInRange({ start: '2026-09-01', end: '2026-11-30' }, [], '2026-11-16')).toEqual([
      { key: '2026-09', label: 'sep 26' },
      { key: '2026-10', label: 'oct 26' },
      { key: '2026-11', label: 'nov 26' },
    ])
  })
})

describe('SummaryTab títulos según el filtro de tiempo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The default custom range ends today, so pin the clock for the asserted dates.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-16T12:00:00-05:00'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const baseSummary = {
    mes: '2026-11',
    period_start: '2026-11-01',
    period_end: '2026-11-16',
    valor_inventario: 0,
    valor_herramientas: 0,
    valor_hato: 0,
    plan_level: 'semilla' as const,
    ingresos_mes: 120000,
    ingresos_produccion: 120000,
    ingresos_animales: 0,
    gastos_salud_mes: 20000,
    utilidad_estimada: 100000,
    patrimonio_estimado: 500000,
    gastos: {
      total: 20000,
      animales: 0,
      insumos: 0,
      salud: 20000,
      cultivos: 0,
      produccion: 0,
      personal: 0,
      otros: 0,
    },
    ingresos_detalle: { leche: 120000 },
  }

  it('muestra "de este mes" por defecto y "del período (DD/MM/YYYY - DD/MM/YYYY)" en Personalizado', async () => {
    render(<SummaryTab summary={baseSummary} />)

    expect(screen.getByText('Ingresos de este mes')).toBeInTheDocument()
    expect(screen.getAllByText('Gastos de este mes').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Resultado de este mes')).toBeInTheDocument()
    expect(screen.getByText('Ingresos por producto de este mes')).toBeInTheDocument()
    expect(
      screen.getByText('Desglose del resultado y valor actual de la finca'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Estos cálculos no se ven afectados por los filtros de tiempo.'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Período del resumen' }))
    fireEvent.click(await screen.findByText('Personalizado'))

    expect(
      await screen.findByText('Ingresos del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
    expect(
      screen.getAllByText('Gastos del período (01/11/2026 - 16/11/2026)').length,
    ).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Resultado del período (01/11/2026 - 16/11/2026)')).toBeInTheDocument()
    expect(
      screen.getByText('Ingresos por producto del período (01/11/2026 - 16/11/2026)'),
    ).toBeInTheDocument()
  })
})

describe('FinancePeriodProvider global en el módulo', () => {
  function ProbeA() {
    const { suffix, setPeriod } = useFinancePeriod()
    return (
      <button type="button" onClick={() => setPeriod('last_month')}>
        A: {suffix}
      </button>
    )
  }

  function ProbeB() {
    const { suffix } = useFinancePeriod()
    return <span>B: {suffix}</span>
  }

  it('comparte el período seleccionado entre componentes del módulo', () => {
    render(
      <FinancePeriodProvider>
        <ProbeA />
        <ProbeB />
      </FinancePeriodProvider>,
    )

    expect(screen.getByText('A: de este mes')).toBeInTheDocument()
    expect(screen.getByText('B: de este mes')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'A: de este mes' }))

    expect(screen.getByText('A: del mes anterior')).toBeInTheDocument()
    expect(screen.getByText('B: del mes anterior')).toBeInTheDocument()
  })

  it('FinanceChartCard sigue el rango y título del tab cuando dateRange está definido', () => {
    const emptySnapshot = {
      animals: [],
      supplies: [],
      tools: [],
      batches: [],
      vaccines: [],
      purchases: [],
      losses: [],
    }
    render(
      <FinanceChartCard
        snapshot={emptySnapshot}
        level="semilla"
        facilityId={null}
        today="2026-11-16"
        period="6"
        onPeriodChange={() => {}}
        dateRange={{ start: '2026-07-01', end: '2026-11-16' }}
        titleSuffix="de este semestre"
        inPeriod="en este semestre"
      />,
    )

    expect(screen.getByText('Finanzas de este semestre')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Ingresos, gastos y resultado en este semestre, como en el Resumen de Finanzas.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Periodo del gráfico' })).toBeNull()
  })
})
