import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FinancePeriodBar } from '@/features/finance/FinancePeriodBar'
import { SuppliersCharts } from '@/features/finance/SuppliersCharts'
import { LIST_PERIODS, filterByDateRange, listPeriodRange } from '@/features/finance/summaryPeriod'

describe('summaryPeriod list helpers', () => {
  const today = '2026-11-15'
  const items = [
    { id: '1', date: '2026-11-10' },
    { id: '2', date: '2026-10-15' },
    { id: '3', date: '2026-03-01' },
    { id: '4', date: '2025-12-20' },
  ]

  it('starts LIST_PERIODS with Este mes followed by the rest', () => {
    expect(LIST_PERIODS[0]).toEqual({ id: 'month', label: 'Este mes' })
    expect(LIST_PERIODS.map((p) => p.id)).toEqual([
      'month',
      'last_month',
      'semester',
      'year',
      'all',
      'custom',
    ])
  })

  it('returns null range for all and keeps all items', () => {
    const range = listPeriodRange('all', today, { from: '', to: '' })
    expect(range).toBeNull()
    expect(filterByDateRange(items, (i) => i.date, range)).toHaveLength(4)
  })

  it('filters current month, last month, year, and custom range', () => {
    const month = listPeriodRange('month', today, { from: '', to: '' })
    expect(month).toEqual({ start: '2026-11-01', end: '2026-11-30' })
    expect(filterByDateRange(items, (i) => i.date, month).map((i) => i.id)).toEqual(['1'])

    const lastMonth = listPeriodRange('last_month', today, { from: '', to: '' })
    expect(lastMonth).toEqual({ start: '2026-10-01', end: '2026-10-31' })
    expect(filterByDateRange(items, (i) => i.date, lastMonth).map((i) => i.id)).toEqual(['2'])

    const year = listPeriodRange('year', today, { from: '', to: '' })
    expect(year).toEqual({ start: '2026-01-01', end: '2026-11-15' })
    expect(filterByDateRange(items, (i) => i.date, year).map((i) => i.id)).toEqual(['1', '2', '3'])

    const custom = listPeriodRange('custom', today, { from: '2026-01-01', to: '2026-10-31' })
    expect(filterByDateRange(items, (i) => i.date, custom).map((i) => i.id)).toEqual(['2', '3'])
  })
})

describe('FinancePeriodBar', () => {
  it('shows date pickers when custom is selected and alerts on inverted range', () => {
    render(
      <FinancePeriodBar
        ariaLabel="Período de ventas"
        period="custom"
        onPeriodChange={vi.fn()}
        custom={{ from: '2026-11-10', to: '2026-11-01' }}
        onCustomChange={vi.fn()}
        today="2026-11-15"
      />,
    )

    expect(screen.getByLabelText('Período de ventas')).toBeInTheDocument()
    expect(screen.getByLabelText('Desde')).toBeInTheDocument()
    expect(screen.getByLabelText('Hasta')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'La fecha inicial no puede ser posterior a la final.',
    )
  })
})

describe('SuppliersCharts', () => {
  it('renders supplier status and purchase comparison cards', () => {
    render(
      <SuppliersCharts
        suppliers={[
          {
            id: 's1',
            name: 'Agroinsumos',
            nit: '9001',
            contactName: 'Ana',
            phone: '300',
            email: 'a@b.co',
            address: 'Calle 1',
            notes: '',
            isActive: true,
            createdAt: '2026-11-01',
          },
          {
            id: 's2',
            name: 'Veterinaria Sur',
            nit: '9002',
            contactName: 'Luis',
            phone: '301',
            email: 'b@b.co',
            address: 'Calle 2',
            notes: '',
            isActive: false,
            createdAt: '2026-11-01',
          },
        ]}
        purchases={[]}
        payments={[]}
      />,
    )

    expect(screen.getByText('Estado de proveedores')).toBeInTheDocument()
    expect(screen.getByText('Compras por proveedor')).toBeInTheDocument()
    expect(screen.getByText('Sin compras registradas')).toBeInTheDocument()
  })
})
