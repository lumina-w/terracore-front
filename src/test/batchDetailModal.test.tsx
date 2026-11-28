import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const access = vi.hoisted(() => ({ profitability: true }))
vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => access }))
vi.mock('@/hooks/useRole', () => ({ useRole: () => ({ isAdmin: false }) }))

import { BatchDetailModal, type StockLine } from '@/features/produccion/BatchDetailModal'
import { stockFlow, unitMargin } from '@/features/produccion/batchFields'
import type { LoteProd } from '@/features/produccion/types'
import type { BatchMovement } from '@/hooks/useBatchMovements'

const batch: LoteProd = {
  _uuid: 'b1',
  id: 'LCH-2026-05-03-001',
  rama: 'pecuaria',
  fecha: '2026-05-03',
  nombre: 'Ordeño mañana',
  producto: 'Leche',
  productoNombre: 'Leche entera',
  ubicacion: 'Sala de ordeño',
  facility: 'f1',
  cantidad: 200,
  unidad: 'L',
  suppliesUsed: [{ name: 'Sal mineral', quantity: 2, unit: 'kg', unit_cost: 5000 }],
  responsable: 'u1',
  horas: null,
  costo: 190000,
  notas: '',
  sale_price: 2000,
}

const movement = (kind: 'salida' | 'ajuste', quantity: number) =>
  ({ id: `${kind}${quantity}`, kind, quantity }) as unknown as BatchMovement

const lines: StockLine[] = [
  { id: 's1', date: '2026-05-04', label: 'Venta a Lácteos SA', quantity: -60 },
  {
    id: 'm1',
    date: '2026-05-05',
    label: 'Consumo interno',
    quantity: -15,
    movement: movement('salida', 15),
  },
  {
    id: 'm2',
    date: '2026-05-06',
    label: 'Ajuste: conteo',
    quantity: 5,
    movement: movement('ajuste', 5),
  },
]

const renderModal = () =>
  render(
    <MemoryRouter>
      <BatchDetailModal
        batch={batch}
        isOpen
        onClose={() => {}}
        available={130}
        stockLines={lines}
        origin="Lola, Canela"
        resolveUser={() => 'Ana'}
        resolveFacility={() => 'Finca El Rancho'}
      />
    </MemoryRouter>,
  )

describe('batch detail helpers', () => {
  it('splits the stock history into sold, other exits and net adjustments', () => {
    expect(stockFlow(lines)).toEqual({ sold: 60, exited: 15, adjusted: 5 })
  })

  it('computes the unit margin and its share of the price, null without both figures', () => {
    expect(unitMargin(2000, 1000)).toEqual({ value: 1000, pct: 50 })
    expect(unitMargin(1000, 1500)).toEqual({ value: -500, pct: -50 })
    expect(unitMargin(null, 1000)).toBeNull()
    expect(unitMargin(2000, null)).toBeNull()
  })
})

describe('batch detail modal', () => {
  it('opens on Resumen with stock, unit profitability and the essential facts only', () => {
    access.profitability = true
    renderModal()
    expect(screen.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('LCH-2026-05-03-001 · Leche: Leche entera · Pecuaria'),
    ).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Disponible del lote' })).toHaveAttribute(
      'aria-valuenow',
      '65',
    )
    expect(screen.getByText(/de 200 L producidos/)).toBeInTheDocument()
    expect(screen.getByText('Vendido')).toBeInTheDocument()
    expect(screen.getByText('Otras salidas')).toBeInTheDocument()
    // Cost per L = (190000 + 2 * 5000) / 200 = 1000; margin = 2000 - 1000.
    expect(screen.getByText('Margen')).toBeInTheDocument()
    expect(screen.getByText('50% del precio')).toBeInTheDocument()
    expect(screen.getByText('Sala de ordeño · Finca El Rancho')).toBeInTheDocument()
    expect(screen.getByText('Lola, Canela')).toBeInTheDocument()
    // Header repeats and empty fields are gone from the grid.
    expect(screen.queryByText('Rama')).not.toBeInTheDocument()
    expect(screen.queryByText('Producto')).not.toBeInTheDocument()
    expect(screen.queryByText('Horas de trabajo')).not.toBeInTheDocument()
    // Detail lives in the other tabs.
    expect(screen.queryByText('Insumos consumidos (1)')).not.toBeInTheDocument()
    expect(screen.queryByText('Venta a Lácteos SA')).not.toBeInTheDocument()
  })

  it('locks the margin on Semilla', () => {
    access.profitability = false
    renderModal()
    expect(screen.getByText('Con Profesional ves el margen de cada lote.')).toBeInTheDocument()
    expect(screen.queryByText('50% del precio')).not.toBeInTheDocument()
  })

  it('shows the cost breakdown and the movements in their own tabs', async () => {
    access.profitability = true
    renderModal()
    await userEvent.click(screen.getByRole('tab', { name: 'Costos' }))
    expect(screen.getByText('Insumos consumidos (1)')).toBeInTheDocument()
    expect(screen.getByText('Sal mineral')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Movimientos (3)' }))
    expect(screen.getByText('Venta a Lácteos SA')).toBeInTheDocument()
    expect(screen.getByText('Ajuste: conteo')).toBeInTheDocument()
  })
})
